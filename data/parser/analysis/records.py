"""Serializable offline analysis contract. No graph entity IDs are allocated here."""

from dataclasses import dataclass, field

from .model import Diagnostic, Evidence, Symbol


@dataclass(frozen=True)
class Site:
    id: str
    program: str
    paragraph: str | None
    operation: str
    evidence: Evidence
    text: str


@dataclass(frozen=True)
class Candidate:
    value: str
    origins: tuple[str, ...]


@dataclass(frozen=True)
class Value:
    definitions: tuple[str, ...] = ()
    candidates: tuple[Candidate, ...] = ()
    reasons: tuple[str, ...] = ()  # nonempty means a further unknown value is possible


@dataclass
class Definition:
    id: str
    symbol: str
    site: Site
    value: Value
    # State just before evaluating this definition, indexed by scoped input ID.
    inputs: dict[str, Value]
    literals: tuple[str, ...]


@dataclass
class Flow:
    source: str
    target: str
    source_name: str
    target_name: str
    site: Site
    source_definitions: tuple[str, ...]
    target_definition: str
    status: str
    reasons: tuple[str, ...]
    relationship_type: str = "FLOWS_TO"
    confidence: str = "inferred"


@dataclass
class Call:
    site: Site
    variable: str
    symbol: str | None
    reaching: Value
    status: str
    target: str | None
    reasons: tuple[str, ...]
    incomplete: bool
    confidence: str
    method: str = "static constant propagation"


@dataclass
class Finding:
    source: str
    target: str
    site: Site
    unit: str
    source_capacity: int
    target_capacity: int
    reason: str
    confidence: str = "inferred"


@dataclass
class Boundary:
    site: Site
    reason: str
    affected: tuple[str, ...] = ()  # empty means unbounded effect


@dataclass
class Report:
    symbols: dict[str, Symbol]
    revision: str | None
    diagnostics: list[Diagnostic]
    definitions: dict[str, Definition] = field(default_factory=dict)
    flows: list[Flow] = field(default_factory=list)
    calls: list[Call] = field(default_factory=list)
    boundaries: list[Boundary] = field(default_factory=list)
    findings: list[Finding] = field(default_factory=list)
    capacity_skips: list[Diagnostic] = field(default_factory=list)
    # Statement ID -> symbol ID -> reaching facts before each modeled use.
    uses: dict[str, dict[str, Value]] = field(default_factory=dict)
