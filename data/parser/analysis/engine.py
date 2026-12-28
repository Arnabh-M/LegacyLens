"""Intra-program may analysis over the Phase 1 representation."""

from collections import Counter, deque

from .control import build, terminates
from .model import Analysis, Diagnostic, Program, Statement, Symbol
from .records import Boundary, Call, Candidate, Definition, Finding, Flow, Report, Site, Value
from .source import QUOTED
from .values import State, Storage, assign, capacity, merge, unknown

OPS = {"MOVE", "ADD", "SUBTRACT", "COMPUTE"}


def initial(sym: Symbol) -> Value | None:
    if (
        not sym.value
        or not sym.is_storage
        or sym.external
        or sym.storage not in ("LOCAL-STORAGE", "WORKING-STORAGE")
    ):
        return None
    literal = sym.value
    if QUOTED.fullmatch(literal):
        literal = literal[1:-1].replace(literal[0] * 2, literal[0])
    elif not literal.isdigit():
        return None
    reasons = (
        ("prior invocation may retain working storage",) if sym.storage == "WORKING-STORAGE" else ()
    )
    return assign(sym.id + "@entry", Value((), (Candidate(literal, ()),), reasons), sym)


def resolve(site: Site, s: Statement, value: Value, index: Counter) -> Call:
    names = sorted({x.value.rstrip().upper() for x in value.candidates})
    reasons = list(value.reasons)
    status = "unresolved"
    if len(names) > 1:
        reasons.append("multiple possible reaching values")
    elif not names:
        reasons.append("no established program name")
    elif not index[names[0]]:
        reasons.append("program unavailable in analyzed sources")
        if not value.reasons:
            status = "external"
    elif index[names[0]] > 1:
        reasons.append("duplicate program name")
    elif not reasons:
        status = "resolved"
    return Call(
        site,
        s.target.value,
        s.target.symbol,
        value,
        status,
        names[0] if status == "resolved" else None,
        tuple(reasons),
        bool(value.reasons),
        "inferred" if status == "resolved" else "unresolved",
    )


def check_size(r: Report, f: Flow, storage: Storage):
    a, b = capacity(r.symbols[f.source]), capacity(r.symbols[f.target])
    if not a or not b or a[0] != b[0] or {f.source, f.target} & storage.unsafe:
        r.capacity_skips.append(
            Diagnostic("capacity_skipped", f.source + " -> " + f.target, f.site.evidence)
        )
    elif a[1] > b[1]:
        kind = "numeric" if a[0] == "digits" else "alphanumeric"
        r.findings.append(
            Finding(
                f.source,
                f.target,
                f.site,
                a[0],
                a[1],
                b[1],
                f"Potential {kind} truncation: destination has fewer {a[0]}",
            )
        )


class Solver:
    def __init__(self, p: Program, report: Report, names: Counter):
        self.rows = p.statements
        self.graph = build(p)
        self.r = report
        self.index = names
        self.sites = [
            Site(f"{p.id}@{i}", p.name, s.paragraph, s.kind, s.evidence, s.text)
            for i, s in enumerate(self.rows)
        ]
        self.storage = Storage(p.symbols)
        self.entry = {"": unknown("uninitialized or external input")}
        for sym in p.symbols:
            val = initial(sym)
            if val and sym.id not in self.storage.unsafe:
                self.entry[sym.id] = val
                did = val.definitions[0]
                site = Site(did, p.name, None, "VALUE", sym.evidence, sym.value)
                report.definitions[did] = Definition(did, sym.id, site, val, {}, (sym.value,))

    def solve(self):
        # Missing state is unreachable. A missing symbol in a reachable state has
        # the current default value (key ""), including the most recent barrier.
        incoming = {
            i: self.entry if i == 0 else {"": unknown("independent paragraph entry")}
            for i in sorted(self.graph.entries)
        }
        queue = deque(incoming)
        queued = set(queue)
        steps = 0
        while queue:
            i = queue.popleft()
            queued.remove(i)
            steps += 1
            if steps > 64 * len(self.rows):
                # Fall back to local statements only. Never publish a partial fixed point.
                incoming = {k: {"": unknown("worklist limit")} for k in incoming}
                self.r.boundaries.append(Boundary(self.sites[i], "worklist limit"))
                break
            after = self.transfer(i, incoming[i], False)
            for j in self.graph.successors.get(i, ()):
                updated = merge(incoming[j], after) if j in incoming else after
                if incoming.get(j) != updated:
                    incoming[j] = updated
                    if j not in queued:
                        queue.append(j)
                        queued.add(j)
        for i, s in enumerate(self.rows):
            if i in incoming:
                self.transfer(i, incoming[i], True)
            elif s.target and s.target.kind == "variable":
                self.r.calls.append(
                    resolve(self.sites[i], s, unknown("no modeled entry path"), self.index)
                )

    def transfer(self, i: int, before: State, emit: bool) -> State:
        s = self.rows[i]
        site = self.sites[i]
        store = self.storage
        r = self.r

        def barrier(reason: str, ids: set[str] | None = None) -> State:
            affected = store.affected(ids) if ids else set()
            if emit:
                r.boundaries.append(Boundary(site, reason, tuple(sorted(affected))))
            lost = unknown(f"{site.id}: {reason}")
            if not affected:
                return {"": lost}
            return {**before, **dict.fromkeys(affected, lost)}

        operands = s.reads + [arg.operand for arg in s.arguments]
        inputs = {o.symbol: before.get(o.symbol, before[""]) for o in operands if o.symbol}
        if emit and inputs:
            r.uses[site.id] = inputs
        if emit and s.target and s.target.kind == "variable":
            value = inputs.get(s.target.symbol, unknown(s.target.status + " target variable"))
            r.calls.append(resolve(site, s, value, self.index))
        if i in self.graph.barriers:
            return barrier(self.graph.barriers[i])
        if terminates(s):
            return before
        if s.target:
            mutable = [
                a.operand
                for a in s.arguments
                if a.mode in ("COMMAREA", "REFERENCE", "RESP", "RESP2", "CHANNEL")
            ]
            if any(not o.symbol for o in mutable):
                return barrier("unknown call side effects")
            ids = store.shared | {o.symbol for o in mutable}
            return barrier("possible call side effects", ids) if ids else before
        if s.kind in OPS and s.writes:
            return self.write(s, site, before, inputs, emit)
        if s.kind in ("DISPLAY", "CONTINUE") or s.text == "EXIT":
            return before
        if s.partial:
            return barrier("unsupported " + s.kind)
        return before

    def write(
        self, s: Statement, site: Site, before: State, inputs: dict[str, Value], emit: bool
    ) -> State:
        # All receivers read the same pre-statement snapshot, including self-dependencies.
        store = self.storage
        r = self.r
        targets = {x.symbol for x in s.writes if x.symbol}
        affected = store.affected(targets)
        invalid = len(targets) != len(s.writes)
        if invalid:
            after = {"": unknown(site.id + ": ambiguous or missing write")}
        else:
            after = {
                **before,
                **dict.fromkeys(affected, unknown(site.id + ": possible storage overlap")),
            }
        if emit and (s.partial or invalid or targets & store.unsafe):
            r.boundaries.append(
                Boundary(
                    site,
                    "partial operands or storage overlap",
                    () if invalid else tuple(sorted(affected)),
                )
            )
        literals = tuple(o.value for o in s.literals)
        for dest in sorted(targets):
            sym = r.symbols[dest]
            did = site.id + ">" + dest
            reasons = set()
            if invalid or s.partial:
                reasons.add("unresolved or overlapping operands")
            if dest in store.unsafe or any(k in store.unsafe for k in inputs):
                reasons.add("REDEFINES or OCCURS")
            if store.relatives[dest] & (targets | inputs.keys()):
                reasons.add("overlapping group access")
            if reasons:
                val = Value((did,), (), tuple(sorted(reasons)))
            elif s.kind != "MOVE":
                val = Value((did,), (), ("arithmetic value not evaluated",))
            elif literals:
                raw = s.text.split(maxsplit=1)[1]
                if raw[0] in "'\"" or literals[0].isdigit():
                    val = assign(did, Value((), (Candidate(literals[0], ()),)), sym)
                else:
                    val = Value((did,), (), ("unsupported literal conversion",))
            else:
                key = next(iter(inputs))
                val = assign(did, inputs[key], sym, r.symbols[key])
            after[dest] = val
            if not emit:
                continue
            r.definitions[did] = Definition(did, dest, site, val, inputs, literals)
            for key, src in inputs.items():
                uncertainty = tuple(sorted(reasons | set(src.reasons)))
                status = "partial" if reasons else "uncertain" if uncertainty else "supported"
                f = Flow(
                    key,
                    dest,
                    r.symbols[key].name,
                    sym.name,
                    site,
                    src.definitions,
                    did,
                    status,
                    uncertainty,
                )
                r.flows.append(f)
                if s.kind == "MOVE":
                    check_size(r, f, store)
        return after


def evaluate(analysis: Analysis) -> Report:
    names = Counter(p.name for p in analysis.programs)
    r = Report(
        {x.id: x for p in analysis.programs for x in p.symbols},
        analysis.revision,
        list(analysis.diagnostics),
    )
    for p in analysis.programs:
        r.diagnostics.extend(p.diagnostics)
        for s in p.statements:
            r.diagnostics.extend(s.diagnostics)
        Solver(p, r, names).solve()
    return r
