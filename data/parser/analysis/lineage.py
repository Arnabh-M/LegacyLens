"""Separate projected field pairs from chains joined on concrete definitions."""

from collections import Counter, defaultdict, deque
from dataclasses import dataclass

from .records import Definition, Flow, Report, Site


@dataclass
class Path:
    steps: tuple[Flow, ...]  # always in assignment order, even for upstream queries
    status: str


@dataclass
class Trace:
    symbol: str
    direction: str
    paths: list[Path]
    truncated: bool
    definitions: dict[str, Definition]
    boundaries: dict[str, Site]


class Lineage:
    def __init__(self, report: Report):
        self.report = report
        self.pairs = defaultdict(list)
        self.up = defaultdict(list)
        self.down = defaultdict(list)
        for f in report.flows:
            self.pairs[f.source, f.target].append(f)
            self.up[f.target].append(f)
            self.down[f.source].append(f)

    def trace(self, symbol: str, direction: str = "down", depth: int = 3, limit: int = 50) -> Trace:
        if symbol not in self.report.symbols:
            raise KeyError(symbol)
        if direction not in ("up", "down") or depth < 1 or limit < 1:
            raise ValueError("Use up/down and positive depth and limit")
        up = direction == "up"
        edges = self.up if up else self.down
        paths = []
        # Include origins even when an upstream literal has no incoming field edge.
        ids = [k for k, d in self.report.definitions.items() if d.symbol == symbol]
        reasons = set()

        def result(cut: bool):
            unique = list(dict.fromkeys(ids))
            # A path can reference several definitions, including multiple alternatives.
            budget = limit * (depth + 1)
            definitions = {k: self.report.definitions[k] for k in unique[:budget]}
            for d in definitions.values():
                reasons.update(d.value.reasons)
            sites = {reason.split(": ", 1)[0] for reason in reasons}
            boundaries = {b.site.id: b.site for b in self.report.boundaries if b.site.id in sites}
            return Trace(
                symbol, direction, paths, cut or len(unique) > budget, definitions, boundaries
            )

        work = deque([(symbol, ())])
        while work:
            key, chain = work.popleft()
            for f in edges[key]:
                if chain:
                    left, right = (f, chain[0]) if up else (chain[-1], f)
                    if left.target_definition not in right.source_definitions:
                        continue
                    if any(x.target_definition == f.target_definition for x in chain):
                        continue
                if len(paths) >= limit:
                    return result(True)
                ids.extend((f.target_definition, *f.source_definitions))
                reasons.update(f.reasons)
                steps = (f, *chain) if up else (*chain, f)
                status = "direct" if not chain else "definition-consistent"
                if any(x.status == "partial" for x in steps):
                    status = "potential"
                paths.append(Path(steps, status))
                if len(steps) < depth:
                    work.append((f.source if up else f.target, steps))
        return result(False)

    def two_steps(self):
        for f in self.report.flows:
            for g in self.down[f.target]:
                if (
                    f.target_definition in g.source_definitions
                    and f.target_definition != g.target_definition
                    and "partial" not in (f.status, g.status)
                ):
                    yield f, g

    def summary(self):
        r = self.report
        return dict(
            direct=len(r.flows),
            pairs=len(self.pairs),
            operations=dict(Counter(f.site.operation for f in r.flows)),
            status=dict(Counter(f.status for f in r.flows)),
            definition_consistent_two_steps=sum(1 for _ in self.two_steps()),
            variable_sites=len(r.calls),
            calls=dict(Counter(c.status for c in r.calls)),
            unresolved_with_candidates=sum(
                c.status == "unresolved" and bool(c.reaching.candidates) for c in r.calls
            ),
            boundaries=len(r.boundaries),
            boundary_reasons=dict(Counter(b.reason for b in r.boundaries)),
            unsupported_effects=sum(b.reason.startswith("unsupported") for b in r.boundaries),
            findings=len(r.findings),
            capacity_skips=len(r.capacity_skips),
        )
