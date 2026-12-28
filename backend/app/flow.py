"""Shared read-only projection of the Phase 2 report. No database writes here."""

import gzip
import hashlib
import json
import sys
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
from threading import Lock

from cachetools import TTLCache
from pydantic import TypeAdapter

DATA = Path("/data-src")
if not DATA.exists():
    DATA = Path(__file__).resolve().parents[2] / "data"
if DATA.is_dir() and str(DATA) not in sys.path:
    sys.path.append(str(DATA))
SOURCE = DATA / "raw" / "carddemo"
ARTIFACT = DATA / ".tmp" / "flow-v1.json.gz"
OWNER = "legacylens:flow:v1"
SYSTEM = "System:CARDDEMO"
LOCK = Lock()
_revisions = TTLCache(maxsize=1, ttl=3)


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


@lru_cache(maxsize=512)
def _hash(path: Path, mtime: int, size: int, ctime: int) -> bytes:
    return hashlib.sha256(path.read_bytes()).digest()


def revision() -> str:
    # Include additions, removals and analyzer edits, memoizing only unchanged files.
    files = [p for p in SOURCE.rglob("*") if p.suffix.lower() in {".cbl", ".cob", ".cpy", ".dcl"}]
    if not files:
        raise ValueError("source unavailable")
    files.extend((DATA / "parser" / "analysis").glob("*.py"))
    files.append(DATA / "parser" / "cobol_parser.py")
    h = hashlib.sha256()
    for p in sorted(files):
        stat = p.stat()
        h.update(p.relative_to(DATA).as_posix().encode() + b"\0")
        h.update(_hash(p, stat.st_mtime_ns, stat.st_size, stat.st_ctime_ns))
    return h.hexdigest()


def edge_id(f):
    return digest(json.dumps([f.site.id, f.source, f.target]).encode())


def position(site):
    return f"{Path(site.evidence.file).name}:{site.evidence.startLine}"


def call_link(call, rows, locations):
    """Attach a single exact graph site. Never change the actual CALLS relationship."""
    if locations[call.site.program, position(call.site)] != 1:
        return {"match": "ambiguous"}
    matches = [
        x for x in rows if x["caller"] == call.site.program and x["evidence"] == position(call.site)
    ]
    if len(matches) != 1:
        return {"match": "ambiguous" if matches else "unmatched"}
    hit = matches[0]
    # Reject a competing call on the same physical line, including after verification.
    if hit.get("hint"):
        expected = (
            f"CALL {call.variable}"
            if call.site.operation == "CALL"
            else f"EXEC {call.site.operation} PROGRAM({call.variable})"
        )
        if "".join(hit["hint"].upper().split()) != "".join(expected.upper().split()):
            return {"match": "ambiguous"}
    expert = hit["target"] if hit["verified"] else None
    unknown = hit["unknownId"]
    if expert:
        state = "expert"
    elif unknown and hit["confidence"] == "unresolved":
        state = "inferred_overlay" if call.target else "unresolved"
    else:
        state = "existing"
    return dict(
        match=state,
        unknownId=unknown,
        expertTarget=expert,
        conflict=bool(expert and call.target and expert != call.target),
        existingCandidates=hit["existingCandidates"] or [],
    )


CALLS = """
MATCH (p:Program)-[r:CALLS]->(t)
RETURN p.name AS caller,r.evidence AS evidence,r.confidence AS confidence,
coalesce(properties(r)['verified'],false) AS verified,t.name AS target,
coalesce(t.hint, properties(r)['wasHint']) AS hint,
CASE WHEN t:Unknown THEN t.uid ELSE properties(r)['wasUnknown'] END AS unknownId,
coalesce(t.candidates,properties(r)['wasCandidates'],[]) AS existingCandidates
"""


def mapping(report, fields):
    """Match declarations, never names alone. One Field may have many scoped instances."""
    lookup = defaultdict(list)
    for f in fields:
        key = (f["file"], f["line"], f["raw"], f["scope"])
        lookup[key].append(f["uid"])
    ids = {v for f in report.flows for v in (f.source, f.target)}
    ids.update(c.symbol for c in report.calls if c.symbol)
    ids.update(v for f in report.findings for v in (f.source, f.target))
    mapped = {}
    for key in sorted(ids):
        x = report.symbols[key]
        loc = x.evidence
        owner = Path(loc.file).stem.upper() if x.includes else x.program
        choices = lookup.get((loc.file, loc.startLine, x.name, owner), [])
        status = "mapped" if len(choices) == 1 else "ambiguous" if choices else "unavailable"
        mapped[key] = dict(fieldUid=choices[0] if len(choices) == 1 else None, mapping=status)
    return mapped


class Snapshot:
    def __init__(self, report, mapped, programs):
        from parser.analysis.lineage import Lineage

        self.report = report
        self.locations = Counter((c.site.program, position(c.site)) for c in report.calls)
        self.programs = sorted(programs)
        self.mapped = mapped
        self.graph = Lineage(report)
        self.by_field = defaultdict(list)
        for key, m in mapped.items():
            if m["fieldUid"]:
                self.by_field[m["fieldUid"]].append(key)
        self.summary = self.graph.summary()


def pack(snapshot):
    data = {
        "dataset": "carddemo",
        "owner": OWNER,
        "mapped": snapshot.mapped,
        "programs": snapshot.programs,
        "report": snapshot.report,
    }
    return gzip.compress(
        json.dumps(data, default=vars, sort_keys=True, separators=(",", ":")).encode(),
        compresslevel=1,
        mtime=0,
    )


@lru_cache(maxsize=1)
def _load(path, signature, checksum, rev):
    from parser.analysis.records import Report

    raw = path.read_bytes()
    if digest(raw) != checksum:
        raise ValueError("artifact mismatch")
    data = json.loads(gzip.decompress(raw))
    if data["dataset"] != "carddemo" or data["owner"] != OWNER or data["report"]["revision"] != rev:
        raise ValueError("stale artifact")
    return Snapshot(
        TypeAdapter(Report).validate_python(data["report"]), data["mapped"], data["programs"]
    )


def current(marker):
    if not marker or marker.get("dataset") != "carddemo" or marker.get("system") != SYSTEM:
        return None
    with LOCK:
        try:
            st = ARTIFACT.stat()
            # Coalesce bursts from one panel on slow Docker bind mounts. The live
            # database marker and local artifact identity are checked on every read.
            key = (ARTIFACT, st.st_mtime_ns, marker["checksum"])
            rev = _revisions.get(key)
            if rev is None:
                rev = revision()
                _revisions[key] = rev
            if marker["revision"] != rev:
                return None
            return _load(
                ARTIFACT, (st.st_mtime_ns, st.st_size, st.st_ctime_ns), marker["checksum"], rev
            )
        except (OSError, KeyError, ValueError, ImportError, EOFError):
            return None
