"""who_calls: what depends on X (upstream): its callers, or the programs using a table/copybook."""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import RELS, Names, Param, Template, bounded, label_of, plural

LABELS = ("Program", "Copybook", "Table", "Module")


def cypher(p: dict[str, Any]) -> str:
    label = label_of(p["id"])
    head = f"MATCH (t:{label} {{uid: $id}})\nCALL (t) {{\n"
    tail = ("}\nRETURN b{.*, _label: labels(b)[0]} AS n, hop, 'upstream' AS dir, "
            f"{RELS} AS edges\nORDER BY hop, coalesce(b.riskScore, 0) DESC, b.name\nLIMIT $limit")
    if label == "Program":
        body = (f"  MATCH path = (b:Program)-[:CALLS*1..{bounded(p['depth'])}]->(t)\n"
                "  WITH b, path ORDER BY length(path)\n"
                "  WITH b, collect(path)[0] AS path\n"
                "  RETURN b, length(path) AS hop, relationships(path) AS rels\n"
                "  UNION ALL\n"
                "  MATCH (b)-[r:RUNS|INVOKES]->(t)\n"
                "  RETURN b, 1 AS hop, [r] AS rels\n")
    elif label == "Copybook":
        body = "  MATCH (b:Program)-[r:INCLUDES]->(t)\n  RETURN b, 1 AS hop, [r] AS rels\n"
    elif label == "Table":
        body = "  MATCH (b:Program)-[r:READS|WRITES]->(t)\n  RETURN b, 1 AS hop, [r] AS rels\n"
    else:
        body = "  MATCH (b:Module)-[r:DEPENDS_ON]->(t)\n  RETURN b, 1 AS hop, [r] AS rels\n"
    return head + body + tail


def describe(p: dict[str, Any], name: Names) -> str:
    x = name(p["id"])
    return {
        "Program": f"Find every program that calls {x}, directly or through up to "
                   f"{p['depth']} other programs, plus the batch jobs and screen transactions "
                   f"that start it.",
        "Copybook": f"Find every program that includes the copybook {x}.",
        "Table": f"Find every program that reads or writes the table {x}.",
        "Module": f"Find the program groups that depend on {x}.",
    }[label_of(p["id"]) or "Program"]


def note(r: dict[str, Any]) -> str:
    label, hop = r["n"]["_label"], r["hop"]
    first = (r.get("edges") or [{}])[0]
    kind = first.get("type", "")
    if label in ("Job", "Transaction"):
        return f"{'Runs' if label == 'Job' else 'Starts'} it directly"
    if kind == "CALLS":
        return "Calls it directly" if hop == 1 else f"Calls it through {hop - 1} other " \
            f"program{'s' if hop > 2 else ''}"
    return {"INCLUDES": "Includes it", "READS": "Reads it", "WRITES": "Writes it",
            "DEPENDS_ON": "Depends on it"}.get(kind, "")


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    x = name(p["id"])
    progs = [r for r in a.rows if r.label == "Program"]
    if label_of(p["id"]) == "Program":
        direct = sum(1 for r in progs if r.hop == 1)
        starters = [r for r in a.rows if r.label in ("Job", "Transaction")]
        more = len(progs) - direct
        text = (f"{plural(len(progs), 'program')} depend on {x}: {direct} call it directly"
                f"{f', {more} more through other programs' if more else ''}.")
        if starters:
            n = plural(len(starters), "job or transaction", "jobs or transactions")
            text += f" It is started by {n}."
        return text
    if not a.rows:
        return f"Nothing depends on {x}."
    if label_of(p["id"]) == "Module":
        return f"{plural(len(a.rows), 'program group')} depend on {x}."
    verb = "include" if label_of(p["id"]) == "Copybook" else "read or write"
    return f"{plural(len(progs), 'program')} {verb} {x}."


TEMPLATE = Template(
    intent="who_calls", title="Who depends on it",
    params=(Param("id", "entity", "Component", labels=LABELS),
            Param("depth", "int", "Hops through callers", default=3, lo=1, hi=5),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("Which programs depend on ACCTUPD?", "Who calls ACCTVAL?",
              "Which programs use the CUSTREC copybook?"),
    describe=describe, cypher=cypher, summarize=summarize, anchor="id", note=note)
