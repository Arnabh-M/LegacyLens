"""Source-backed IR. IDs are local to the analysis, never graph UIDs."""

from dataclasses import dataclass, field
from typing import Literal


@dataclass(frozen=True)
class Evidence:
    file: str
    startLine: int
    endLine: int
    startColumn: int
    endColumn: int


@dataclass(frozen=True)
class Diagnostic:
    code: str
    detail: str
    evidence: Evidence


@dataclass(frozen=True)
class Symbol:
    id: str
    program: str
    storage: str
    name: str
    level: int
    evidence: Evidence
    parent: str | None
    qualified: tuple[str, ...]
    pic: str | None = None
    usage: str | None = None
    value: str | None = None
    redefines: str | None = None
    occurs: str | None = None
    includes: tuple[Evidence, ...] = ()
    external: bool = False
    justified: bool = False

    @property
    def is_storage(self) -> bool:
        return self.level != 88


@dataclass(frozen=True)
class Operand:
    kind: Literal["literal", "variable"]
    value: str
    evidence: Evidence
    status: Literal["literal", "resolved", "ambiguous", "unresolved"]
    symbol: str | None = None
    candidates: tuple[str, ...] = ()


@dataclass(frozen=True)
class Argument:
    operand: Operand
    mode: str


@dataclass
class Statement:
    kind: str
    program: str
    section: str | None
    paragraph: str | None
    evidence: Evidence
    text: str
    reads: list[Operand] = field(default_factory=list)
    writes: list[Operand] = field(default_factory=list)
    literals: list[Operand] = field(default_factory=list)
    target: Operand | None = None
    arguments: list[Argument] = field(default_factory=list)
    expression: tuple[str, ...] = ()
    diagnostics: list[Diagnostic] = field(default_factory=list)
    partial: bool = False


@dataclass
class Program:
    name: str
    id: str
    symbols: list[Symbol] = field(default_factory=list)
    statements: list[Statement] = field(default_factory=list)
    diagnostics: list[Diagnostic] = field(default_factory=list)


@dataclass
class Analysis:
    files: list[str]
    programs: list[Program]
    diagnostics: list[Diagnostic]
    revision: str | None = None
