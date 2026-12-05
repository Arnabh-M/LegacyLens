"""programs_in_module: what a program group (or a whole business area) contains."""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import RELS, Names, Param, Template, label_of, plural

BODY = {
    "Module": "  MATCH (t)-[r:CONTAINS]->(b:Program)\n  RETURN b, 1 AS hop, [r] AS rels\n",
    "Domain": ("  MATCH (t)-[r:HAS_MODULE]->(b:Module)\n  RETURN b, 1 AS hop, [r] AS rels\n"
               "  UNION ALL\n"
               "  MATCH (t)-[:HAS_MODULE]->(:Module)-[r:CONTAINS]->(b:Program)\n"
               "  RETURN b, 2 AS hop, [r] AS rels\n"),
}


def cypher(p: dict[str, Any]) -> str:
    label = label_of(p["id"])
    return (f"MATCH (t:{label} {{uid: $id}})\nCALL (t) {{\n{BODY[label]}}}\n"
            "RETURN b{.*, _label: labels(b)[0]} AS n, hop, 'downstream' AS dir, "
            f"{RELS} AS edges\nORDER BY hop, coalesce(b.riskScore, 0) DESC, b.name\nLIMIT $limit")


def note(r: dict[str, Any]) -> str:
    n = r["n"]
    if n["_label"] == "Module":
        return f"{n.get('programCount', '?')} programs. {n.get('description') or ''}".strip()
    return f"{str(n.get('type', '')).capitalize()} program, risk {n.get('riskScore', '?')} " \
           f"({n.get('riskBand', '?')}), {n.get('loc', '?')} lines"


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    progs = [r for r in a.rows if r.label == "Program"]
    mods = [r for r in a.rows if r.label == "Module"]
    top = progs[0] if progs else None
    text = (f"{name(p['id'])} has {plural(len(mods), 'program group')} and "
            if mods else f"{name(p['id'])} has ")
    text += f"{plural(len(progs), 'program')}."
    if top and top.riskScore is not None:
        text += f" The riskiest is {top.name} (risk {top.riskScore})."
    return text


TEMPLATE = Template(
    intent="programs_in_module", title="What a group contains",
    params=(Param("id", "entity", "Program group or business area", labels=("Module", "Domain")),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("What programs are in ACCOUNTS-CORE?", "What is in LOANS-SERVICING?"),
    describe=lambda p, name: (f"List what {name(p['id'])} contains, riskiest first."),
    cypher=cypher, summarize=summarize, anchor="id", note=note)
