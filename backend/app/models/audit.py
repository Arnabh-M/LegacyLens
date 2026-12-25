"""Pydantic models for Junk Finder (/api/orphans) and Compliance Audit Log (/api/audit-log)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.models.verify import VerifiedCall

OrphanKind = Literal["all", "programs", "fields", "copybooks"]


class OrphanItem(BaseModel):
    id: str
    name: str
    label: Literal["Program", "Field", "Copybook"]
    domain: str | None = None
    copybook: str | None = None
    file: str | None = None
    loc: int | None = None
    riskScore: int | None = None
    mayBeDynamic: bool = False
    note: str


class OrphanCounts(BaseModel):
    programs: int = 0
    fields: int = 0
    copybooks: int = 0
    total: int = 0


class OrphansResponse(BaseModel):
    kind: OrphanKind
    counts: OrphanCounts
    items: list[OrphanItem] = Field(default_factory=list)


class AuditEvent(BaseModel):
    id: str
    timestamp: str
    kind: str
    target: str
    summary: str
    tier: str | None = None
    status: str = "ok"


class AuditSummary(BaseModel):
    verifiedCount: int = 0
    eventCount: int = 0
    hosted: bool = False


class AuditLogResponse(BaseModel):
    verifiedCalls: list[VerifiedCall] = Field(default_factory=list)
    events: list[AuditEvent] = Field(default_factory=list)
    summary: AuditSummary
