"""Ask contract (BUILD_PLAN 10.1 `/api/ask`, `/api/ask/run`). Mirror changes in
frontend/src/api/types.ts."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

from app.models.graph import GraphNode, GraphPayload

Role = Literal["business", "architect", "developer"]
ParamKind = Literal["entity", "int", "enum", "text"]


class AskRequest(BaseModel):
    question: str = Field(min_length=2, max_length=300)
    role: Role = "architect"
    # The user picked a different match for a phrase: {"ACCT-NO": "Column:ACCT_BAL.acct_no"}
    choices: dict[str, str] = Field(default_factory=dict, max_length=6)


class EntityOption(BaseModel):
    id: str
    label: str
    name: str
    context: str
    score: float


class MatchedEntity(EntityOption):
    """A phrase of the question linked to a node, with the closest alternatives."""
    text: str
    alternatives: list[EntityOption] = Field(default_factory=list)


class Ambiguity(BaseModel):
    """A phrase that fits several things equally well: the user must pick one."""
    text: str
    options: list[EntityOption]


class ParamSpec(BaseModel):
    """One template setting, for the Edit form. Entity params are changed through the chips."""
    name: str
    kind: ParamKind
    label: str
    value: Any = None
    options: list[str] = Field(default_factory=list)
    min: int | None = None
    max: int | None = None
    labels: list[str] = Field(default_factory=list)  # entity params: the node types accepted


class AskResponse(BaseModel):
    question: str
    interpretation: str
    matchedEntities: list[MatchedEntity] = Field(default_factory=list)
    ambiguities: list[Ambiguity] = Field(default_factory=list)
    source: Literal["template", "llm", "none"] = "template"
    intent: str | None = None
    title: str | None = None  # the template's short name, e.g. "Who depends on it"
    confidence: float = 0.0
    params: dict[str, Any] = Field(default_factory=dict)
    paramSpec: list[ParamSpec] = Field(default_factory=list)
    cypher: str = ""
    autoRun: bool = False
    queryToken: str | None = None
    runAs: Literal["answer", "impact"] = "answer"
    suggestions: list[str] = Field(default_factory=list)  # example questions that do work
    message: str | None = None  # why nothing can run yet (no template, missing name, ...)
    # Phase 6: who chose the query (keyword rules, or the AI), what the validator checked and
    # rewrote (source "llm"), and which model wrote or picked it.
    routedBy: Literal["rules", "ai"] = "rules"
    checks: list[str] = Field(default_factory=list)
    model: str | None = None


class AskRunRequest(BaseModel):
    """Run a stored interpretation (`queryToken`), or a template with edited `params`.
    The client never sends Cypher: the server rebuilds it from the vetted template."""
    queryToken: str | None = Field(default=None, max_length=64)
    intent: str | None = Field(default=None, max_length=40)
    params: dict[str, Any] = Field(default_factory=dict, max_length=10)


class AnswerRow(BaseModel):
    """One line of the answer list, in the answer's own order (riskiest, nearest, path order)."""
    id: str
    label: str
    name: str
    hop: int = 0
    note: str = ""
    riskScore: int | None = None


class AnswerTable(BaseModel):
    """The plain values an AI-written query returned, as columns and rows. A cell is text, a
    number, a node reference {id, label, name}, or a list of those."""
    columns: list[str]
    rows: list[list[Any]]


class AskAnswer(GraphPayload):
    intent: str
    title: str
    anchor: GraphNode | None = None  # the subject in the middle of the answer map
    interpretation: str = ""  # what ran, in plain English (changes when settings are edited)
    answerSummary: str
    rows: list[AnswerRow] = Field(default_factory=list)
    cypher: str
    params: dict[str, Any] = Field(default_factory=dict)
    runAs: Literal["answer", "impact"] = "answer"
    table: AnswerTable | None = None  # AI-written queries only
    followUps: list[str] = Field(default_factory=list)  # Phase 8: next questions (all vetted)
