"""Explain contract (BUILD_PLAN 10.1 `/api/explain`, 12). Mirror changes in
frontend/src/api/types.ts."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.models.ask import Role

Wording = Literal["business", "developer"]


class ExplainRequest(BaseModel):
    """Explain one node (with its neighbourhood) or a set of nodes (an answer)."""
    nodeIds: list[str] = Field(min_length=1, max_length=60)
    role: Role = "architect"
    wording: Wording | None = None  # default: developer for the Developer role, else business
    question: str | None = Field(default=None, max_length=300)  # the question being answered


class EvidenceRef(BaseModel):
    """One item a sentence is based on: a node or a relationship of the graph."""
    ref: str  # the short id the explainer used: n1, e4
    kind: Literal["node", "edge"]
    id: str  # node uid, or relationship id
    label: str  # node label, or relationship type
    name: str  # node name, or "ACCTUPD → ACCTVAL"
    nodeIds: list[str]  # what to highlight on the map (a relationship: both ends)
    evidence: str = ""  # file:line, for relationships
    confidence: str | None = None


class Sentence(BaseModel):
    text: str
    evidence: list[EvidenceRef]


class Explanation(BaseModel):
    summary: list[Sentence]
    risks: list[Sentence] = Field(default_factory=list)
    followUps: list[str] = Field(default_factory=list)
    source: Literal["llm", "rules"]
    model: str | None = None  # e.g. "Groq · openai/gpt-oss-120b"
    wording: Wording
    groundedIn: int = 0  # distinct graph items the kept sentences cite
    contextSize: int = 0  # graph items the explainer was given
    dropped: int = 0  # sentences removed because they had no valid evidence
    note: str | None = None  # why the rule-based explainer was used, etc.
