"""Public models for the isolated static-flow API."""

from typing import Literal

from pydantic import BaseModel


class Evidence(BaseModel):
    file: str
    startLine: int
    endLine: int
    startColumn: int
    endColumn: int


class Site(BaseModel):
    id: str
    program: str
    paragraph: str | None
    operation: str
    evidence: Evidence
    text: str


class Variable(BaseModel):
    id: str
    name: str
    label: str = "FlowVariable"
    program: str
    programUid: str
    storage: str
    qualified: list[str]
    declaration: Evidence
    pic: str | None
    fieldUid: str | None
    mapping: str
    traceable: bool


class Availability(BaseModel):
    available: bool = False
    status: str = "unavailable"
    revision: str | None = None
    limitations: list[str] = []


class Summary(Availability):
    counts: dict[str, int | dict[str, int]] = {}


class Symbols(Availability):
    items: list[Variable] = []
    total: int = 0


class Edge(BaseModel):
    id: str
    source: str
    target: str
    type: str = "FLOWS_TO"
    operation: str
    confidence: str
    status: str
    site: Site
    sourceDefinitions: list[str]
    targetDefinition: str
    reasons: list[str]


class Path(BaseModel):
    direction: Literal["up", "down"]
    status: Literal["direct", "definition-consistent", "potential"]
    edges: list[str]


class Finding(BaseModel):
    source: str
    target: str
    sourceName: str
    targetName: str
    site: Site
    unit: str
    sourceCapacity: int
    targetCapacity: int
    confidence: str
    reason: str


class Findings(Availability):
    items: list[Finding] = []
    total: int = 0


class Candidate(BaseModel):
    value: str
    origins: list[str]
    internal: bool


class Call(BaseModel):
    site: Site
    variable: str
    symbol: str | None
    status: str
    target: str | None
    confidence: str
    method: str
    candidates: list[Candidate]
    incomplete: bool
    reasons: list[str]
    definitions: list[str]
    assignments: dict[str, Site]
    match: str
    unknownId: str | None = None
    expertTarget: str | None = None
    conflict: bool = False
    existingCandidates: list[str] = []


class Calls(Availability):
    items: list[Call] = []
    total: int = 0


class Trace(Availability):
    root: Variable | None = None
    choices: list[Variable] = []
    nodes: list[Variable] = []
    edges: list[Edge] = []
    paths: list[Path] = []
    definitions: dict[str, Site] = {}
    boundaries: list[Site] = []
    findings: list[Finding] = []
    summary: dict[str, int] = {}
    truncated: bool = False
    analysisMode: str = "definition_consistent"
