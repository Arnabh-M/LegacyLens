"""Bounded reaching facts. Unknown alternatives are separate from known candidates."""

import re
from collections import defaultdict

from .model import Symbol
from .records import Candidate, Value

LIMIT = 16
WIDE = Value(reasons=("analysis limit exceeded",))
State = dict[str, Value]


def unknown(reason: str) -> Value:
    return Value(reasons=(reason,))


def join(a: Value, b: Value) -> Value:
    if a == b:
        return a
    if WIDE in (a, b):
        return WIDE
    origins: dict[str, set[str]] = defaultdict(set)
    for c in a.candidates + b.candidates:
        origins[c.value].update(c.origins)
    ids = tuple(sorted(set(a.definitions + b.definitions)))
    reasons = tuple(sorted(set(a.reasons + b.reasons)))
    if max(len(origins), len(ids), len(reasons)) > LIMIT or any(
        len(o) > LIMIT * 2 for o in origins.values()
    ):
        return WIDE
    return Value(
        ids, tuple(Candidate(v, tuple(sorted(o))) for v, o in sorted(origins.items())), reasons
    )


def merge(a: State, b: State) -> State:
    return {k: join(a.get(k, a[""]), b.get(k, b[""])) for k in a.keys() | b.keys()}


def capacity(s: Symbol) -> tuple[str, int] | None:
    if s.usage not in (None, "DISPLAY") or not s.pic or s.occurs or s.redefines or s.justified:
        return None
    m = re.fullmatch(r"([9X])(?:\(([0-9]{1,5})\)|\1*)", s.pic)
    if not m:
        return None
    width = int(m[2]) if m[2] else len(s.pic)
    return ("digits" if m[1] == "9" else "characters", width) if width else None


def assign(did: str, src: Value, dest: Symbol, source: Symbol | None = None) -> Value:
    """Only propagate exact, fitting elementary values. Preserve provenance on a copy."""
    size = capacity(dest)
    reasons = set(src.reasons)
    candidates = []
    for c in src.candidates:
        if not size or (source and (not capacity(source) or capacity(source)[0] != size[0])):
            reasons.add("unsupported conversion")
            continue
        unit, n = size
        v = c.value
        if unit == "digits" and not re.fullmatch("[0-9]+", v):
            reasons.add("unsupported numeric conversion")
        elif len(v) > n:
            reasons.add("possible truncation")
        elif len(c.origins) >= 2 * LIMIT:
            reasons.add("provenance limit exceeded")
        else:
            if unit == "digits":
                v = v.zfill(n)
            candidates.append(Candidate(v, tuple(sorted({*c.origins, did}))))
    return Value((did,), tuple(candidates), tuple(sorted(reasons)))


class Storage:
    """Conservative group overlap, not a byte-layout or pointer analysis."""

    def __init__(self, syms: list[Symbol]):
        self.by_id = {x.id: x for x in syms}
        self.relatives: dict[str, set[str]] = defaultdict(set)
        self.unsafe: set[str] = set()
        self.shared: set[str] = set()
        self.names: dict[str, set[str]] = defaultdict(set)
        for x in syms:
            self.names[x.name].add(x.id)
            if x.storage in ("LINKAGE", "FILE") or x.external:
                self.shared.add(x.id)
            parent = x.parent
            while parent:
                self.relatives[x.id].add(parent)
                self.relatives[parent].add(x.id)
                parent = self.by_id[parent].parent
        for x in syms:
            if x.redefines or x.occurs:
                self.unsafe.update({x.id, *self.relatives[x.id]})
                for other in self.names.get(x.redefines or "", ()):
                    self.unsafe.update({other, *self.relatives[other]})

    def affected(self, ids: set[str]) -> set[str]:
        result = set(ids)
        for key in ids:
            result.update(self.relatives[key])
        if ids & self.unsafe:
            result.update(self.unsafe)
        return result
