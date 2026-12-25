"""Read-only Junk Finder (/api/orphans) and Compliance Audit Log (/api/audit-log) endpoints."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Query

from app.db import audit
from app.models.audit import AuditLogResponse, OrphanKind, OrphansResponse

router = APIRouter()


@router.get("/orphans", response_model=OrphansResponse)
async def get_orphans(
    kind: OrphanKind = "all",
    limit: Annotated[int, Query(ge=10, le=140)] = 140,
) -> OrphansResponse:
    """List orphan Programs, unused Fields, and unreferenced Copybooks (read-only)."""
    return await audit.list_orphans(kind=kind, limit=limit)


@router.get("/audit-log", response_model=AuditLogResponse)
async def get_audit_log(
    limit: Annotated[int, Query(ge=1, le=200)] = 100,
) -> AuditLogResponse:
    """Return expert-verified CALLS from Neo4j and recent analytical events (read-only)."""
    return await audit.get_audit_log(limit=limit)
