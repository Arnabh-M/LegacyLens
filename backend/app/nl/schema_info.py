"""The graph's schema as discovered from the live database (BUILD_PLAN 10.3 step 4, 10.4).

Used twice: as context for the LLM prompt, and by the validator ("every label and relationship
type used must exist"). Discovered, not hard-coded, so a different (e.g. real-COBOL) dataset
works unchanged. Cached 5 minutes and cleared when /api/connect switches database.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.db.cache import cached
from app.db.driver import run_read


@dataclass(frozen=True)
class SchemaInfo:
    labels: dict[str, tuple[str, ...]]  # label -> property names
    patterns: tuple[tuple[str, str, str, int], ...]  # (from label, type, to label, count)
    rel_props: dict[str, tuple[str, ...]]  # type -> property names
    values: dict[str, tuple[str, ...]]  # 'Domain.name' -> its values (small sets only)

    @property
    def rel_types(self) -> frozenset[str]:
        return frozenset(t for _, t, _, _ in self.patterns)

    def prompt_text(self) -> str:
        """Compact schema description for the LLM."""
        lines = ["Node labels and their properties:"]
        for label, props in sorted(self.labels.items()):
            lines.append(f"  (:{label} {{{', '.join(props)}}})")
        lines.append("Relationships (direction matters; count in brackets):")
        for a, t, b, c in self.patterns:
            lines.append(f"  (:{a})-[:{t}]->(:{b})  [{c}]")
        lines.append("Relationship properties:")
        for t, props in sorted(self.rel_props.items()):
            lines.append(f"  {t}: {', '.join(props)}")
        lines.append("Known values:")
        for key, vals in sorted(self.values.items()):
            lines.append(f"  {key}: {', '.join(vals)}")
        return "\n".join(lines)


@cached(ttl=300)
async def schema_info() -> SchemaInfo:
    props = await run_read(
        "MATCH (n) WHERE NOT n:LLFlow WITH labels(n)[0] AS l, keys(n) AS ks UNWIND ks AS k "
        "RETURN l, collect(DISTINCT k) AS ks ORDER BY l")
    pats = await run_read(
        "MATCH (a)-[r]->(b) WHERE NOT a:LLFlow AND NOT b:LLFlow "
        "RETURN labels(a)[0] AS a, type(r) AS t, labels(b)[0] AS b, "
        "count(*) AS c ORDER BY t, a, b")
    rprops = await run_read(
        "MATCH (a)-[r]->(b) WHERE NOT a:LLFlow AND NOT b:LLFlow "
        "WITH type(r) AS t, keys(r) AS ks UNWIND ks AS k "
        "RETURN t, collect(DISTINCT k) AS ks ORDER BY t")
    small = await run_read(  # names of the labels with few nodes: areas, groups, screens…
        "MATCH (n) WHERE NOT n:LLFlow WITH labels(n)[0] AS l, collect(n.name) AS names "
        "WHERE size(names) <= 30 "
        "RETURN l, names ORDER BY l")
    enums = await run_read(
        "MATCH (p:Program) WITH collect(DISTINCT p.type) AS types, "
        "collect(DISTINCT p.riskBand) AS bands "
        "MATCH (a)-[r]->(b) WHERE NOT a:LLFlow AND NOT b:LLFlow "
        "WITH types, bands, collect(DISTINCT r.confidence) AS conf "
        "RETURN types, bands, conf")
    values = {f"{r['l']}.name": tuple(sorted(str(x) for x in r["names"] if x)) for r in small}
    if enums:
        e = enums[0]
        values["Program.type"] = tuple(sorted(e["types"]))
        values["Program.riskBand"] = tuple(sorted(e["bands"]))
        values["relationship confidence"] = tuple(sorted(e["conf"]))
    return SchemaInfo(
        labels={r["l"]: tuple(sorted(r["ks"])) for r in props},
        patterns=tuple((r["a"], r["t"], r["b"], int(r["c"])) for r in pats),
        rel_props={r["t"]: tuple(sorted(r["ks"])) for r in rprops}, values=values)
