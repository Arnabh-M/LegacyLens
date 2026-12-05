"""The BUILD_PLAN §14 performance targets, timed on the real queries.

Each query runs without the app's 5-minute cache (`__wrapped__` is the undecorated function), so a
cache hit can't flatter the numbers: this is what the first user to ask pays. Times are measured
inside the backend process, around the Neo4j call (what the timing middleware logs as well).
"""

from __future__ import annotations

import statistics
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from itertools import cycle

from app.db import queries
from app.impact import field, traversal


@dataclass
class Timing:
    name: str
    target_ms: float
    runs: list[float]

    @property
    def median(self) -> float:
        return statistics.median(self.runs)

    @property
    def worst(self) -> float:
        return max(self.runs)

    @property
    def ok(self) -> bool:
        """The target holds for the typical call (median); the worst is shown, not judged."""
        return self.median < self.target_ms


SEARCH_TERMS = cycle(["acct", "cust", "loan", "pay", "card", "stmt", "intr"])


async def _first(agen) -> None:
    """Time to the first streamed event (hop 1), then stop the trace."""
    try:
        await anext(agen)
    finally:
        await agen.aclose()


async def _search() -> None:
    await queries.search.__wrapped__(next(SEARCH_TERMS), (), 8)


TARGETS: list[tuple[str, float, Callable[[], Awaitable[object]]]] = [
    ("Overview (7 business areas)", 1000, lambda: queries.overview.__wrapped__("domain", None)),
    ("Expand a module (ACCOUNTS-CORE)", 500,
     lambda: queries.expand.__wrapped__("Module:ACCOUNTS-CORE", None, 80, 0)),
    ("Search type-ahead", 200, _search),
    ("Impact hop 1 (ACCTUPD)", 1000,
     lambda: _first(traversal.stream("Program:ACCTUPD", "both", 3, (), True, 140))),
    ("Field impact hop 1 (CUST-ACCT-NO)", 1000,
     lambda: _first(field.stream(node_id="Field:CUST-ACCT-NO"))),
    ("Field impact, depth 3 (CUST-ACCT-NO)", 3000,
     lambda: field.run(node_id="Field:CUST-ACCT-NO", max_depth=3)),
]


async def measure(runs: int = 5) -> list[Timing]:
    out = []
    for name, target, fn in TARGETS:
        times = []
        for _ in range(runs):
            t0 = time.perf_counter()
            await fn()
            times.append((time.perf_counter() - t0) * 1000)
        out.append(Timing(name, target, times))
    return out
