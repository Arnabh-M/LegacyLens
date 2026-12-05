"""table_writers: which programs write table T. Without a table: the shared tables, those written
by more than one program (a classic source of change risk)."""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import RELS, Names, Param, Template, plural

ONE = """MATCH (t:Table {uid: $id})
MATCH (b:Program)-[r:WRITES]->(t)
WITH t, b, [r] AS rels
RETURN b{.*, _label: labels(b)[0]} AS n, 1 AS hop, 'upstream' AS dir,
       'Writes it (' + coalesce(rels[0].evidence, '') + ')' AS note, @RELS AS edges
ORDER BY coalesce(b.riskScore, 0) DESC, b.name
LIMIT $limit""".replace("@RELS", RELS)

SHARED = """MATCH (t:Table)<-[w:WRITES]-(:Program)
WITH t, count(w) AS writers WHERE writers > 1
CALL (t, writers) {
  RETURN t AS b, 1 AS hop, 'Written by ' + toString(writers) + ' programs' AS note, [] AS rels
  UNION ALL
  MATCH (b:Program)-[r:WRITES]->(t)
  RETURN b, 2 AS hop, 'Writes ' + t.name AS note, [r] AS rels
}
RETURN b{.*, _label: labels(b)[0]} AS n, hop, 'downstream' AS dir, note, @RELS AS edges
ORDER BY hop, b.name
LIMIT $limit""".replace("@RELS", RELS)


def describe(p: dict[str, Any], name: Names) -> str:
    if p.get("id"):
        return f"Find every program that writes the table {name(p['id'])}, riskiest first."
    return ("Find the shared tables, those written by more than one program, and the programs "
            "that write each of them.")


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    if p.get("id"):
        n = sum(1 for r in a.rows if r.label == "Program")
        return f"{plural(n, 'program')} write {name(p['id'])}." if n else \
            f"No program writes {name(p['id'])}."
    tables = [r for r in a.rows if r.label == "Table"]
    writers = sum(1 for r in a.rows if r.label == "Program")
    return (f"{plural(len(tables), 'table')} {'is' if len(tables) == 1 else 'are'} written by "
            f"more than one program ({plural(writers, 'writer')} in all).")


TEMPLATE = Template(
    intent="table_writers", title="Who writes a table",
    params=(Param("id", "entity", "Table (leave empty for shared tables)", labels=("Table",),
                  required=False),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("Which programs write CUST_MASTER?", "Which tables are written by more than one "
              "program?"),
    describe=describe, cypher=lambda p: ONE if p.get("id") else SHARED, summarize=summarize,
    anchor="id")
