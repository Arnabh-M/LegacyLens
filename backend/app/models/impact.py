"""Impact-analysis contract (BUILD_PLAN 10.1, 11). Mirror changes in frontend/src/api/types.ts."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field, model_validator

from app.models.graph import GraphEdge, GraphNode, GraphPayload, RiskBreakdown, UnresolvedCall
from app.models.verify import VerifiedCall

Direction = Literal["up", "down", "both"]
ChangeType = Literal["length", "type", "rename", "delete"]
ChangeTag = Literal["must_change", "must_test", "safe"]


class ImpactRequest(BaseModel):
    nodeId: str = Field(max_length=140)
    direction: Direction = "both"
    maxDepth: int = Field(default=3, ge=1, le=5)
    relTypes: list[str] | None = None
    includeInferred: bool = True
    limit: int = Field(default=300, ge=10, le=300)  # nearest nodes first; the UI asks for 150


class FieldImpactRequest(BaseModel):
    """Either a field name (`CUST-ACCT-NO`) or its id (`Field:CUST-ACCT-NO`)."""
    fieldName: str | None = Field(default=None, max_length=60)
    nodeId: str | None = Field(default=None, max_length=140)
    changeType: ChangeType = "length"
    newPic: str | None = Field(default=None, max_length=40, pattern=r"^[A-Za-z0-9() .,+\-]*$")
    includeInferred: bool = True
    maxDepth: int = Field(default=3, ge=1, le=5)

    @model_validator(mode="after")
    def _one_of(self) -> FieldImpactRequest:
        if not (self.fieldName or self.nodeId):
            raise ValueError("Send fieldName or nodeId")
        return self


class ImpactSummary(BaseModel):
    """Counts the UI shows as the summary line and the confidence honesty meter."""
    byLabel: dict[str, int] = Field(default_factory=dict)
    upstream: int = 0
    downstream: int = 0
    maxHop: int = 0
    certainEdges: int = 0
    inferredEdges: int = 0
    unresolvedEdges: int = 0
    certainShare: float = 1.0  # certain / all edges in the result (1.0 when there are none)
    text: str = ""


Bucket = Literal["must_change", "must_test", "safe", "manual_audit"]


class ActionItem(BaseModel):
    """One thing to act on in the action plan: a program, job, transaction or unresolved call."""
    id: str  # the node to select when clicked (the `?` node for an unresolved call)
    name: str
    label: str
    reason: str
    evidence: list[str] = Field(default_factory=list)
    confidence: Literal["certain", "inferred", "unresolved"] = "certain"
    riskScore: int | None = None


class ApprovalTier(BaseModel):
    """Who has to sign the change off (D-077): 1 routine, 2 review, 3 controlled. Every reason
    that applies is listed, the ones that set the level first."""
    level: Literal[1, 2, 3] = 1
    name: str = "Routine"
    approver: str = "Peer review"
    reasons: list[str] = Field(default_factory=list)
    sensitive: list[str] = Field(default_factory=list)  # sensitive fields / columns reached


class ActionPlan(BaseModel):
    """The traffic-light action list (D-076), built only from what the result already holds:
    red must change, amber must test, green safe, and manual audit for calls we couldn't follow."""
    basis: Literal["generic", "field"] = "generic"
    mustChange: list[ActionItem] = Field(default_factory=list)
    mustTest: list[ActionItem] = Field(default_factory=list)
    safe: list[ActionItem] = Field(default_factory=list)
    manualAudit: list[ActionItem] = Field(default_factory=list)
    rules: dict[Bucket, str] = Field(default_factory=dict)  # how each bucket was decided
    certainLinks: int = 0
    totalLinks: int = 0
    confidencePct: int = 100  # floor(certain / total * 100): a guess never rounds up to 100
    tier: ApprovalTier = Field(default_factory=ApprovalTier)


class ImpactResult(GraphPayload):
    """GraphPayload (nodes carry `hop` + `direction`) plus the summary and the start's risk."""
    start: GraphNode
    mode: Literal["generic", "field"] = "generic"
    summary: ImpactSummary = Field(default_factory=ImpactSummary)
    risk: RiskBreakdown | None = None
    followUps: list[str] = Field(default_factory=list)  # Phase 8: next questions (all vetted)
    actions: ActionPlan = Field(default_factory=ActionPlan)
    verified: list[VerifiedCall] = Field(default_factory=list)  # D-078: expert-resolved calls


class ChecklistItem(BaseModel):
    """One affected program in field mode, tagged with what has to happen to it."""
    id: str
    name: str
    tag: ChangeTag
    reason: str
    usesField: bool
    mode: Literal["read", "write"] | None = None  # how its paragraphs use the field
    paragraphs: list[str] = Field(default_factory=list)
    evidence: list[str] = Field(default_factory=list)
    confidence: Literal["certain", "inferred"] = "certain"
    riskScore: int | None = None


class ScopeItem(BaseModel):
    """A batch job or online transaction that runs an affected program: what to re-test."""
    id: str
    name: str
    label: Literal["Job", "Transaction"]
    schedule: str | None = None
    programs: list[str] = Field(default_factory=list)


class FieldCounts(BaseModel):
    programsUsing: int = 0
    programsIncludeOnly: int = 0
    programsViaTables: int = 0
    tables: int = 0
    columns: int = 0
    rules: int = 0
    jobs: int = 0
    transactions: int = 0
    unresolved: int = 0
    hiddenInferred: int = 0  # links left out because includeInferred = false


class FieldImpactResult(ImpactResult):
    mode: Literal["generic", "field"] = "field"
    changeType: ChangeType = "length"
    pic: str | None = None
    newPic: str | None = None
    counts: FieldCounts = Field(default_factory=FieldCounts)
    checklist: list[ChecklistItem] = Field(default_factory=list)
    testScope: list[ScopeItem] = Field(default_factory=list)


class ImpactHop(BaseModel):
    """One SSE `hop` event: the nodes first reached at this distance, and their links."""
    hop: int
    of: int  # how many hops were asked for (for "Hop 2 of 3…")
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)
    truncated: bool = False


class UnresolvedEvent(BaseModel):
    """SSE `unresolved` event: every call we couldn't follow, plus any `?` nodes not yet sent."""
    unresolved: list[UnresolvedCall] = Field(default_factory=list)
    verified: list[VerifiedCall] = Field(default_factory=list)  # calls an expert resolved
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)
