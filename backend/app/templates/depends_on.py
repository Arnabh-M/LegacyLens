"""depends_on: what X depends on (downstream): programs it calls, tables, copybooks, `?` calls."""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import RELS, Names, Param, Template, bounded, label_of, plural

LABELS = ("Program", "Module")


def cypher(p: dict[str, Any]) -> str:
    label = label_of(p["id"])
    if label == "Program":
        body = (f"  MATCH path = (t)-[:CALLS*1..{bounded(p['depth'])}]->(b:Program)\n"
                "  WITH b, path ORDER BY length(path)\n"
                "  WITH b, collect(path)[0] AS path\n"
                "  RETURN b, length(path) AS hop, relationships(path) AS rels\n"
                "  UNION ALL\n"
                "  MATCH (t)-[r:READS|WRITES|INCLUDES|CALLS]->(b) WHERE NOT b:Program\n"
                "  RETURN b, 1 AS hop, [r] AS rels\n")
    else:
        body = "  MATCH (t)-[r:DEPENDS_ON]->(b:Module)\n  RETURN b, 1 AS hop, [r] AS rels\n"
    return (f"MATCH (t:{label} {{uid: $id}})\nCALL (t) {{\n{body}}}\n"
            "RETURN b{.*, _label: labels(b)[0]} AS n, hop, 'downstream' AS dir, "
            f"{RELS} AS edges\nORDER BY hop, labels(b)[0], coalesce(b.riskScore, 0) DESC, b.name\n"
            "LIMIT $limit")


def describe(p: dict[str, Any], name: Names) -> str:
    x = name(p["id"])
    if label_of(p["id"]) == "Module":
        return f"Find the program groups that {x} depends on."
    return (f"Find what {x} depends on: the programs it calls (directly or up to {p['depth']} "
            f"hops away), the tables it reads and writes, the copybooks it includes, and any "
            f"calls we couldn't resolve.")


def note(r: dict[str, Any]) -> str:
    kind = ((r.get("edges") or [{}])[-1]).get("type", "")
    hop = r["hop"]
    if r["n"]["_label"] == "Unknown":
        return "A call whose target couldn't be worked out"
    if kind == "CALLS":
        return "Called directly" if hop == 1 else f"Called through {hop - 1} other " \
            f"program{'s' if hop > 2 else ''}"
    return {"READS": "Read by it", "WRITES": "Written by it", "INCLUDES": "Included by it",
            "DEPENDS_ON": "It depends on this group"}.get(kind, "")


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    x = name(p["id"])
    count = {lbl: sum(1 for r in a.rows if r.label == lbl)
             for lbl in ("Program", "Table", "Copybook", "Unknown", "Module")}
    if label_of(p["id"]) == "Module":
        return f"{x} depends on {plural(count['Module'], 'program group')}."
    parts = [plural(count["Program"], "program"), plural(count["Table"], "table"),
             plural(count["Copybook"], "copybook")]
    text = f"{x} depends on {', '.join(parts)}."
    if count["Unknown"]:
        text += f" {plural(count['Unknown'], 'call')} couldn't be resolved."
    return text


TEMPLATE = Template(
    intent="depends_on", title="What it depends on",
    params=(Param("id", "entity", "Component", labels=LABELS),
            Param("depth", "int", "Hops through calls", default=2, lo=1, hi=5),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("What does ACCTUPD depend on?", "What does LNCALC01 call?",
              "What does ACCOUNTS-CORE depend on?"),
    describe=describe, cypher=cypher, summarize=summarize, anchor="id", note=note)
