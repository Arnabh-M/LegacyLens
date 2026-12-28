"""API contract (BUILD_PLAN 10.1). Mirror any change in frontend/src/api/types.ts."""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

Confidence = Literal["certain", "inferred", "unresolved"]


class GraphNode(BaseModel):
    id: str  # the node's uid, e.g. "Program:ACCTUPD" (stable across reseeds)
    label: str
    name: str
    props: dict[str, Any] = Field(default_factory=dict)
    hop: int | None = None
    direction: Literal["upstream", "downstream"] | None = None
    parent: str | None = None


class GraphEdge(BaseModel):
    id: str
    type: str
    source: str
    target: str
    confidence: Confidence = "certain"
    evidence: str = ""
    props: dict[str, Any] = Field(default_factory=dict)


class UnresolvedCall(BaseModel):
    edgeId: str
    from_: str = Field(alias="from")
    hint: str
    kind: str
    evidence: str

    model_config = {"populate_by_name": True}


class GraphPayload(BaseModel):
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)
    truncated: bool = False
    totalAvailable: int = 0
    unresolved: list[UnresolvedCall] = Field(default_factory=list)


class ConnectRequest(BaseModel):
    demo: bool = False
    uri: str | None = None
    user: str | None = None
    password: str | None = None
    database: str | None = None


class EdgesRequest(BaseModel):
    """The ids currently on screen; the response has the relationships among them."""
    ids: list[str] = Field(min_length=1, max_length=400)
    includeUnknown: bool = True


class CountItem(BaseModel):
    name: str
    count: int


class SchemaSummary(BaseModel):
    labels: list[CountItem]
    relationshipTypes: list[CountItem]
    nodeCount: int
    relationshipCount: int
    gdsAvailable: bool
    communityMethod: str | None = None
    dataset: str | None = None
    datasetLabel: str | None = None


class ConnectResponse(BaseModel):
    connected: bool
    database: str
    schema_: SchemaSummary = Field(alias="schema")

    model_config = {"populate_by_name": True}


class SearchHit(BaseModel):
    id: str
    label: str
    name: str
    context: str
    score: float


class RiskFactor(BaseModel):
    key: str
    label: str
    value: int
    weight: int
    contribution: float


class RiskBreakdown(BaseModel):
    score: int
    band: Literal["low", "medium", "high"]
    factors: list[RiskFactor]


class KnowledgeCard(BaseModel):
    purpose: str | None = None
    inputs: list[str] = Field(default_factory=list)
    outputs: list[str] = Field(default_factory=list)
    rules: list[str] = Field(default_factory=list)
    jobs: list[str] = Field(default_factory=list)
    owners: dict[str, str] = Field(default_factory=dict)
    risk: RiskBreakdown | None = None


class RelationCount(BaseModel):
    type: str
    direction: Literal["in", "out"]
    count: int


class NodeDetail(BaseModel):
    node: GraphNode
    card: KnowledgeCard | None = None
    relationCounts: list[RelationCount] = Field(default_factory=list)
    source: str | None = None  # source snippet, when the dataset provides one
    sourceFile: str | None = None
    snippetStartLine: int | None = None
    startLine: int | None = None
    endLine: int | None = None
    sourceUrl: str | None = None
    queryMs: int | None = None
