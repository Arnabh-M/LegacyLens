"""Expert verification (D-078): the only place the app writes to the graph.

An expert says where an unresolved call really goes. In one write transaction we:
  1. create a certain CALLS link from the caller to the real program, carrying the original
     evidence plus who verified it, when and why, and a snapshot of the `?` node;
  2. delete the unresolved link, and the `?` node if nothing else uses it.
Then the precomputed risk scores and module links are refreshed (04_precompute.cypher, the
same file the seed runs) and every cached answer is dropped, so every view shows the new graph.

`unverify_all` puts every verified call back exactly as it was: tests and the demo reset use it.
All Cypher is parameterised.
"""

from __future__ import annotations

import logging
import re
from datetime import UTC, datetime
from pathlib import Path

from app.db import cache, driver
from app.models.verify import VerifyRequest, VerifyResult

log = logging.getLogger("legacylens.verify")

PRECOMPUTE = (Path("/data-src/cypher/04_precompute.cypher"),  # mounted in the dev container
              Path(__file__).resolve().parents[3] / "data" / "cypher" / "04_precompute.cypher")
REFRESH_TIMEOUT_S = 60.0


class VerifyError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


Q_CALL = ("MATCH (p:Program)-[r:CALLS]->(u:Unknown {uid: $unknown}) "
          "RETURN p.name AS source, r.confidence AS confidence LIMIT 1")
Q_TARGET = "MATCH (t:Program {name: $target}) RETURN t.name AS name LIMIT 1"
Q_VERIFY = (
    "MATCH (p:Program)-[r:CALLS]->(u:Unknown {uid: $unknown}) "
    "WHERE r.confidence = 'unresolved' "
    "MATCH (t:Program {name: $target}) WHERE t <> p "
    "WITH p, r, u, t LIMIT 1 "
    "CREATE (p)-[n:CALLS]->(t) "
    "SET n.confidence = 'certain', n.evidence = r.evidence, n.paragraph = r.paragraph, "
    "    n.verified = true, n.verifiedBy = $expert, n.verifiedAt = $at, "
    "    n.verifyReason = $reason, n.wasUnknown = u.uid, n.wasName = u.name, "
    "    n.wasHint = u.hint, n.wasKind = u.kind, n.wasUnknownReason = u.reason, "
    "    n.wasCandidates = u.candidates, n.wasReason = r.reason "
    "DELETE r "
    "WITH p, t, n, u "
    "OPTIONAL MATCH (u)-[x]-() "
    "WITH p, t, n, u, count(x) AS left "
    "FOREACH (_ IN CASE WHEN left = 0 THEN [1] ELSE [] END | DELETE u) "
    "RETURN p.name AS source, t.name AS target, coalesce(n.wasHint, n.wasName) AS hint, "
    "       coalesce(n.evidence, '') AS evidence")
Q_UNVERIFY = (
    "MATCH (p:Program)-[n:CALLS]->(:Program) WHERE n.verified = true "
    "MERGE (u:Unknown {uid: n.wasUnknown}) "
    "ON CREATE SET u.name = n.wasName, u.hint = n.wasHint, u.kind = n.wasKind, "
    "              u.reason = n.wasUnknownReason, u.candidates = coalesce(n.wasCandidates, []) "
    "CREATE (p)-[r:CALLS]->(u) "
    "SET r.confidence = 'unresolved', r.evidence = n.evidence, r.paragraph = n.paragraph, "
    "    r.reason = n.wasReason "
    "DELETE n "
    "RETURN count(*) AS restored")
Q_COUNT = "MATCH ()-[n:CALLS]->() WHERE n.verified = true RETURN count(n) AS n"


def split_statements(text: str) -> list[str]:
    """The seed's rule: split on ';' at line ends, dropping // comment lines."""
    lines = [ln for ln in text.splitlines() if not ln.strip().startswith("//")]
    parts = re.split(r";\s*$", "\n".join(lines), flags=re.MULTILINE)
    return [p.strip() for p in parts if p.strip()]


async def refresh_precomputed() -> bool:
    """Re-run 04_precompute.cypher so risk scores ("Why 78?"), fan-out and module links match
    the graph again. False when the file can't be found (the graph is right; scores lag)."""
    path = next((p for p in PRECOMPUTE if p.is_file()), None)
    if path is None:
        log.warning("precompute file not found; risk scores not refreshed")
        return False
    stmts = [(s, {}) for s in split_statements(path.read_text(encoding="utf-8"))]
    await driver.run_write(stmts, timeout=REFRESH_TIMEOUT_S)
    return True


async def verify(req: VerifyRequest) -> VerifyResult:
    call = await driver.run_read(Q_CALL, {"unknown": req.unknownId})
    if not call:
        raise VerifyError(404, "That unresolved call no longer exists: it may already have been "
                               "verified. Run the impact again to refresh.")
    if call[0]["confidence"] != "unresolved":
        raise VerifyError(409, "That call is not unresolved, so there is nothing to verify.")
    target = req.target.strip().upper()
    if not await driver.run_read(Q_TARGET, {"target": target}):
        raise VerifyError(404, f"There is no program named {target} in this database.")
    if target == call[0]["source"]:
        raise VerifyError(422, "A program can't be verified as calling itself.")

    at = datetime.now(UTC).isoformat(timespec="seconds")
    params = {"unknown": req.unknownId, "target": target, "expert": req.expert.strip(),
              "reason": req.reason.strip(), "at": at}
    rows = (await driver.run_write([(Q_VERIFY, params)]))[0]
    if not rows:  # someone else verified it between the check and the write
        raise VerifyError(409, "That call was verified by someone else a moment ago.")
    row = rows[0]
    log.info("verified %s %s -> %s by %r", row["source"], row["hint"], row["target"],
             params["expert"])
    refreshed = await refresh_precomputed()
    cache.clear_all()
    return VerifyResult(source=row["source"], target=row["target"], hint=row["hint"] or "",
                        evidence=row["evidence"], expert=params["expert"],
                        reason=params["reason"], verifiedAt=at,
                        database=driver.get_database(), riskRefreshed=refreshed)


async def unverify_all() -> int:
    """Put every verified call back as the unresolved call it was. Returns how many."""
    restored = (await driver.run_write([(Q_UNVERIFY, {})]))[0][0]["restored"]
    if restored:
        await refresh_precomputed()
        cache.clear_all()
    return int(restored)


async def count_verified() -> int:
    return int((await driver.run_read(Q_COUNT))[0]["n"])
