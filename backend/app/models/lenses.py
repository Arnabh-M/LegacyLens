"""Contract for the Phase 7 lenses: knowledge cards and the dependency matrix.
Mirrored in frontend/src/api/types.ts: change both in the same commit."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

Band = Literal["low", "medium", "high"]


class CardsRequest(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=150)


class CardSection(BaseModel):
    """One group of related items, e.g. "Reads (inputs)": CUST_MASTER, STMT_HDR (2 in total)."""

    key: str  # "READS:out", or "derived:fields" for links that skip the paragraph level
    title: str
    items: list[str]
    total: int


class ComponentCard(BaseModel):
    id: str
    label: str
    name: str
    purpose: str
    where: str | None = None  # module, table, copybook or program it belongs to
    domain: str | None = None
    cluster: int | None = None  # Louvain community (programs and modules)
    riskScore: int | None = None
    riskBand: Band | None = None
    sections: list[CardSection]


class MatrixRow(BaseModel):
    id: str
    name: str
    group: str  # business area (domain)
    cluster: int | None = None
    size: int  # programs in a module; lines of code for a program
    riskBand: Band | None = None


class MatrixCell(BaseModel):
    """Row `source` depends on column `target` (calls it, reads data it writes, or may call it)."""

    source: str
    target: str
    weight: int
    certain: int
    inferred: int
    unresolved: int


class MatrixPayload(BaseModel):
    level: Literal["module", "program"]
    scope: str | None = None  # the module, at program level
    rows: list[MatrixRow]
    cells: list[MatrixCell]


class MatrixLink(BaseModel):
    """One program-level link behind a matrix cell."""

    kind: Literal["calls", "data", "unresolved"]
    fromId: str
    fromName: str
    toId: str
    toName: str
    via: str | None = None  # the table (data) or the dynamic call (unresolved)
    evidence: str
    confidence: Literal["certain", "inferred", "unresolved"]
