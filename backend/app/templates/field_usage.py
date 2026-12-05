"""field_usage: where field F is used. Copybook that defines it (upstream), programs that use it
(one derived line per program, via its paragraphs), programs that only include it, its columns."""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import N, Names, Param, Template, plural

CYPHER = """MATCH (f:Field {uid: $id})<-[d:DEFINES]-(c:Copybook)
CALL (f, c, d) {
  WITH c AS b, [d] AS rels
  RETURN b, 1 AS hop, 'upstream' AS dir, rels, [] AS paras
  UNION ALL
  MATCH (c)<-[i:INCLUDES]-(b:Program)
  OPTIONAL MATCH (b)-[:CONTAINS]->(para:Paragraph)-[u:USES_FIELD]->(f)
  WITH b, i, collect(para.name) AS paras, collect(u) AS uses
  RETURN b, CASE WHEN size(uses) > 0 THEN 1 ELSE 2 END AS hop, 'downstream' AS dir,
         CASE WHEN size(uses) > 0 THEN [] ELSE [i] END AS rels, paras
  UNION ALL
  MATCH (f)-[m:MAPS_TO]->(b:Column)
  RETURN b, 1 AS hop, 'downstream' AS dir, [m] AS rels, [] AS paras
}
WITH f, b, hop, dir, rels, paras,
     [x IN COLLECT { MATCH (b)-[:CONTAINS]->(:Paragraph)-[u:USES_FIELD]->(f) RETURN u } |
      x.confidence] AS confs
RETURN @N AS n, hop, dir, paras,
  [r IN rels | {id: elementId(r), type: type(r), source: startNode(r).uid,
                target: endNode(r).uid, props: properties(r)}] +
  CASE WHEN size(paras) > 0 THEN [{id: 'uses:' + b.uid + '->' + f.uid, type: 'USES_FIELD',
    source: b.uid, target: f.uid, props: {derived: true, via: paras,
    confidence: CASE WHEN 'certain' IN confs THEN 'certain' ELSE 'inferred' END}}]
  ELSE [] END AS edges
ORDER BY hop, CASE labels(b)[0] WHEN 'Program' THEN 0 WHEN 'Copybook' THEN 1 ELSE 2 END,
         coalesce(b.riskScore, 0) DESC, b.name
LIMIT $limit""".replace("@N", N)


def note(r: dict[str, Any]) -> str:
    label, paras = r["n"]["_label"], r.get("paras") or []
    if label == "Copybook":
        return "Defines the field"
    if label == "Column":
        return f"DB2 column the field is stored in (table {r['n'].get('table', '?')})"
    if paras:
        more = f" and {len(paras) - 2} more" if len(paras) > 2 else ""
        return f"Uses it in {', '.join(paras[:2])}{more}"
    return "Includes the copybook but never uses the field"


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    using = sum(1 for r in a.rows if r.label == "Program" and r.hop == 1)
    only = sum(1 for r in a.rows if r.label == "Program" and r.hop == 2)
    cols = sum(1 for r in a.rows if r.label == "Column")
    cb = next((r.name for r in a.rows if r.label == "Copybook"), "?")
    return (f"{name(p['id'])} is defined in copybook {cb}. {plural(using, 'program')} use it, "
            f"{only} more only include the copybook. It is stored in "
            f"{plural(cols, 'DB2 column')}.")


TEMPLATE = Template(
    intent="field_usage", title="Where a data item is used",
    params=(Param("id", "entity", "Data item", labels=("Field",)),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("Where is CUST-ACCT-NO used?", "Which programs use ACCT-BAL-AMT?"),
    describe=lambda p, name: (f"Find where the data item {name(p['id'])} is used: the copybook "
                              f"that defines it, every program that uses it (and in which "
                              f"paragraphs), programs that only include it, and the DB2 columns "
                              f"it is stored in."),
    cypher=lambda p: CYPHER, summarize=summarize, anchor="id", note=note)
