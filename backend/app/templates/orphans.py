"""orphans: programs nobody calls, runs or starts (dead-code candidates), or data items no
paragraph uses. A program that an unresolved dynamic call might reach is flagged, not hidden."""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import Names, Param, Template, plural

PROGRAMS = """MATCH (b:Program)
WHERE NOT EXISTS { ()-[:CALLS]->(b) } AND NOT EXISTS { ()-[:RUNS|INVOKES]->(b) }
OPTIONAL MATCH (u:Unknown) WHERE b.name IN u.candidates
WITH b, collect(u.hint) AS maybe
RETURN b{.*, _label: 'Program'} AS n, 1 AS hop, 'downstream' AS dir, [] AS edges,
  CASE WHEN size(maybe) > 0 THEN 'May be reached by a dynamic call (' + maybe[0] + ')'
       ELSE 'No caller, job or transaction' END AS note
ORDER BY size(maybe), b.name
LIMIT $limit"""

FIELDS = """MATCH (b:Field)
WHERE NOT EXISTS { ()-[:USES_FIELD]->(b) }
RETURN b{.*, _label: 'Field'} AS n, 1 AS hop, 'downstream' AS dir, [] AS edges,
  'Defined in ' + b.copybook + ', used by no paragraph' AS note
ORDER BY b.copybook, b.name
LIMIT $limit"""


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    n = len(a.rows)
    if p["kind"] == "fields":
        more = " (the first ones are shown)" if a.truncated else ""
        return f"{plural(n, 'data item')} {'is' if n == 1 else 'are'} never used{more}."
    maybe = sum(1 for r in a.rows if r.note.startswith("May"))
    text = (f"{plural(n, 'program')} {'has' if n == 1 else 'have'} no caller, job or "
            f"transaction: dead-code candidates.")
    if maybe:
        text += f" {maybe} of them might still be reached by a dynamic call: check first."
    return text


TEMPLATE = Template(
    intent="orphans", title="Nobody uses it",
    params=(Param("kind", "enum", "Look for", default="programs", options=("programs", "fields")),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("Which programs nobody calls?", "Which data items are never used?"),
    describe=lambda p, name: (
        "Find programs that nobody calls, runs or starts (dead-code candidates), and flag any "
        "that an unresolved dynamic call might still reach." if p["kind"] == "programs" else
        "Find data items that no paragraph uses."),
    cypher=lambda p: PROGRAMS if p["kind"] == "programs" else FIELDS, summarize=summarize)
