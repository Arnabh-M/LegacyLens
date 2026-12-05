"""Shared state passed between generate.py and demo_story.py."""

from __future__ import annotations

import random
from dataclasses import dataclass, field

from generator.graph import Graph, uid


@dataclass
class Prog:
    name: str
    module: str
    domain: str
    type: str  # batch | online
    paras: list[tuple[str, int, int]]  # (name, startLine, endLine)
    # Call layer: 0 = driver / entry point ... 5 = leaf utility. CALLs only go to a higher
    # layer (ties broken by name), so the call graph is acyclic like a real batch/online stack.
    tier: int = 0

    @property
    def uid(self) -> str:
        return uid("Program", self.name)

    @property
    def order(self) -> tuple[int, str]:
        """Total order for CALLs: a program may only call programs with a larger order."""
        return (self.tier, self.name)

    def para_uid(self, para: str) -> str:
        return uid("Paragraph", f"{self.name}.{para}")

    def body_paras(self) -> list[tuple[str, int, int]]:
        """Paragraphs that do real work (not MAIN / EXIT)."""
        return [p for p in self.paras if p[0] not in ("0000-MAIN", "9999-EXIT")]


@dataclass
class DemoSets:
    """Which nodes belong to the planted CUST-ACCT-NO story (random generation avoids them)."""
    affected: set[str] = field(default_factory=set)       # the ~30 programs that INCLUDE CUSTREC
    users: set[str] = field(default_factory=set)          # the ~25 that USE CUST-ACCT-NO
    include_only: set[str] = field(default_factory=set)   # the ~5 that only include it
    field_paras: set[str] = field(default_factory=set)    # paragraph uids that use the field
    field: str = "CUST-ACCT-NO"
    copybook: str = "CUSTREC"
    tables: tuple[str, ...] = ("CUST_MASTER", "ACCT_BAL", "TXN_HIST")
    columns: tuple[tuple[str, str], ...] = (
        ("CUST_MASTER", "cust_acct_no"), ("ACCT_BAL", "acct_no"), ("TXN_HIST", "acct_no"),
    )


@dataclass
class Ctx:
    rng: random.Random
    g: Graph = field(default_factory=Graph)
    progs: dict[str, Prog] = field(default_factory=dict)
    module_domain: dict[str, str] = field(default_factory=dict)
    module_obj: dict[str, str] = field(default_factory=dict)
    cb_domain: dict[str, str] = field(default_factory=dict)
    cb_fields: dict[str, list[str]] = field(default_factory=dict)
    table_domain: dict[str, str] = field(default_factory=dict)
    includes: dict[str, list[str]] = field(default_factory=dict)  # program -> copybooks
    orphans: set[str] = field(default_factory=set)
    demo: DemoSets = field(default_factory=DemoSets)
    unknown_seq: int = 0

    def progs_in(self, *, domain: str | None = None, module: str | None = None,
                 type_: str | None = None) -> list[Prog]:
        out = [p for p in self.progs.values()
               if (domain is None or p.domain == domain)
               and (module is None or p.module == module)
               and (type_ is None or p.type == type_)]
        return sorted(out, key=lambda p: p.name)

    def line_in(self, prog: Prog, para: tuple[str, int, int] | None = None) -> tuple[str, int]:
        """A plausible (paragraph name, source line) inside one of the program's paragraphs."""
        p = para or self.rng.choice(prog.body_paras() or prog.paras)
        return p[0], self.rng.randint(p[1] + 1, p[2] - 1)

    def evidence(self, prog: Prog, para: tuple[str, int, int] | None = None) -> tuple[str, str]:
        name, line = self.line_in(prog, para)
        return name, f"{prog.name}.cbl:{line}"
