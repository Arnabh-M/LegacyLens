"""Read-only Junk Finder (orphans) and Compliance/Audit Log queries + ring buffer (Item 7)."""

from __future__ import annotations

import threading
import uuid
from collections import deque
from datetime import UTC, datetime
from typing import Any

from app.config import get_settings
from app.db.driver import run_read
from app.models.audit import (
    AuditEvent,
    AuditLogResponse,
    AuditSummary,
    OrphanCounts,
    OrphanItem,
    OrphanKind,
    OrphansResponse,
)
from app.models.verify import VerifiedCall
from app.templates import orphans as orphans_tpl

_LOCK = threading.Lock()
_EVENTS: deque[AuditEvent] = deque(maxlen=200)

Q_ORPHAN_COPYBOOKS = """
MATCH (b:Copybook)
WHERE NOT EXISTS { ()-[:INCLUDES]->(b) }
RETURN b{.*, _label: 'Copybook'} AS n,
       'Included by no program' AS note
ORDER BY b.name
LIMIT $limit
"""

Q_VERIFIED_CALLS = """
MATCH (p:Program)-[n:CALLS]->(t:Program)
WHERE n.verified = true
RETURN p.name AS source,
       t.name AS target,
       coalesce(n.wasHint, n.wasName, '') AS hint,
       coalesce(n.evidence, '') AS evidence,
       coalesce(n.verifiedBy, '') AS expert,
       coalesce(n.verifyReason, '') AS reason,
       coalesce(n.verifiedAt, '') AS verifiedAt
ORDER BY n.verifiedAt DESC
LIMIT $limit
"""


def record_event(
    kind: str,
    target: str,
    summary: str,
    *,
    tier: str | None = None,
    status: str = "ok",
) -> None:
    """Append an analytical event to the bounded in-memory ring buffer. Never raises."""
    try:
        ev = AuditEvent(
            id=uuid.uuid4().hex[:12],
            timestamp=datetime.now(UTC).isoformat(timespec="seconds"),
            kind=kind,
            target=target[:120],
            summary=summary[:280],
            tier=tier,
            status=status,
        )
        with _LOCK:
            _EVENTS.appendleft(ev)
    except Exception:
        pass


def clear_events() -> None:
    with _LOCK:
        _EVENTS.clear()


def _to_orphan(row: dict[str, Any], label: str) -> OrphanItem:
    n = row["n"]
    note = str(row.get("note") or "")
    return OrphanItem(
        id=n["uid"],
        name=n["name"],
        label=label,  # type: ignore[arg-type]
        domain=n.get("domain"),
        copybook=n.get("copybook"),
        file=n.get("file"),
        loc=n.get("loc"),
        riskScore=n.get("riskScore"),
        mayBeDynamic=note.startswith("May be reached"),
        note=note,
    )


async def list_orphans(kind: OrphanKind = "all", limit: int = 140) -> OrphansResponse:
    """Return unreferenced Programs, Fields, and Copybooks using orphans.py queries."""
    lim = max(10, min(limit, 140))
    prog_rows = await run_read(orphans_tpl.PROGRAMS, {"limit": lim})
    field_rows = await run_read(orphans_tpl.FIELDS, {"limit": lim})
    cb_rows = await run_read(Q_ORPHAN_COPYBOOKS, {"limit": lim})

    progs = [_to_orphan(r, "Program") for r in prog_rows]
    fields = [_to_orphan(r, "Field") for r in field_rows]
    cbs = [_to_orphan(r, "Copybook") for r in cb_rows]

    counts = OrphanCounts(
        programs=len(progs),
        fields=len(fields),
        copybooks=len(cbs),
        total=len(progs) + len(fields) + len(cbs),
    )
    if kind == "programs":
        items = progs
    elif kind == "fields":
        items = fields
    elif kind == "copybooks":
        items = cbs
    else:
        items = progs + fields + cbs
    return OrphansResponse(kind=kind, counts=counts, items=items)


async def get_audit_log(limit: int = 100) -> AuditLogResponse:
    """Return expert-verified CALLS from Neo4j plus recent in-memory analytical events."""
    lim = max(1, min(limit, 200))
    rows = await run_read(Q_VERIFIED_CALLS, {"limit": lim})
    verified = [VerifiedCall(**r) for r in rows]
    with _LOCK:
        events = list(_EVENTS)[:lim]
    return AuditLogResponse(
        verifiedCalls=verified,
        events=events,
        summary=AuditSummary(
            verifiedCount=len(verified),
            eventCount=len(events),
            hosted=get_settings().hosted,
        ),
    )
