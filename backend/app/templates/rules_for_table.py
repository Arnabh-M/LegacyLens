"""rules_for_table: business rules that relate to a table (or a column, data item or program),
and the programs where each rule is implemented.

A rule relates to a table when it governs the table itself, or governs a data item stored in one
of the table's columns. That second link is drawn as one derived line rule -> table (D-044).
"""

from __future__ import annotations

from typing import Any

from app.models.ask import AskAnswer
from app.templates.base import Names, Param, Template, label_of, plural

LABELS = ("Table", "Column", "Field", "Program")

# Each finder yields (rule, gid, gp, why, gtype): the rule, the id and properties of its line to t,
# and why it is related. Only these fixed texts are placed in the query.
FINDERS = {
    "Table": """    MATCH (rule:BusinessRule)-[g:GOVERNS]->(t)
    RETURN rule, elementId(g) AS gid, properties(g) AS gp, 'Governs the table' AS why,
           'GOVERNS' AS gtype
    UNION
    MATCH (t)-[:HAS_COLUMN]->(c:Column)<-[:MAPS_TO]-(f:Field)<-[g:GOVERNS]-(rule:BusinessRule)
    RETURN rule, 'gov:' + rule.uid + '->' + t.uid AS gid,
           g{.*, derived: true, via: [f.name, c.name]} AS gp,
           'Governs ' + f.name + ', stored in column ' + c.name AS why, 'GOVERNS' AS gtype""",
    "Column": """    MATCH (tab:Table)-[:HAS_COLUMN]->(t)
    MATCH (rule:BusinessRule)-[g:GOVERNS]->(tab)
    RETURN rule, 'gov:' + rule.uid + '->' + t.uid AS gid,
           g{.*, derived: true, via: [tab.name]} AS gp,
           'Governs its table ' + tab.name AS why, 'GOVERNS' AS gtype
    UNION
    MATCH (f:Field)-[:MAPS_TO]->(t)
    MATCH (rule:BusinessRule)-[g:GOVERNS]->(f)
    RETURN rule, 'gov:' + rule.uid + '->' + t.uid AS gid,
           g{.*, derived: true, via: [f.name]} AS gp,
           'Governs ' + f.name + ', stored in this column' AS why, 'GOVERNS' AS gtype""",
    "Field": """    MATCH (rule:BusinessRule)-[g:GOVERNS]->(t)
    RETURN rule, elementId(g) AS gid, properties(g) AS gp, 'Governs the data item' AS why,
           'GOVERNS' AS gtype
    UNION
    MATCH (t)-[:MAPS_TO]->(:Column)<-[:HAS_COLUMN]-(tab:Table)<-[g:GOVERNS]-(rule:BusinessRule)
    RETURN rule, 'gov:' + rule.uid + '->' + t.uid AS gid,
           g{.*, derived: true, via: [tab.name]} AS gp,
           'Governs table ' + tab.name + ', where it is stored' AS why, 'GOVERNS' AS gtype""",
    "Program": """    MATCH (rule:BusinessRule)-[g:IMPLEMENTED_IN]->(:Paragraph)<-[:CONTAINS]-(t)
    RETURN DISTINCT rule, 'impl:' + rule.uid + '->' + t.uid AS gid, g{.*, derived: true} AS gp,
           'Implemented in it' AS why, 'IMPLEMENTED_IN' AS gtype
    UNION
    MATCH (t)-[:READS|WRITES]->(tab:Table)<-[g:GOVERNS]-(rule:BusinessRule)
    RETURN rule, 'gov:' + rule.uid + '->' + t.uid AS gid,
           g{.*, derived: true, via: [tab.name]} AS gp,
           'Governs table ' + tab.name + ', which it uses' AS why, 'GOVERNS' AS gtype""",
}


def cypher(p: dict[str, Any]) -> str:
    label = label_of(p["id"])
    return f"""MATCH (t:{label} {{uid: $id}})
CALL (t) {{
{FINDERS[label]}
}}
CALL (t, rule, gid, gp, why, gtype) {{
  RETURN rule AS b, 1 AS hop, why AS note,
         [{{id: gid, type: gtype, source: rule.uid, target: t.uid, props: gp}}] AS edges
  UNION ALL
  MATCH (rule)-[i:IMPLEMENTED_IN]->(para:Paragraph)<-[:CONTAINS]-(b:Program)
  WHERE b <> t
  RETURN b, 2 AS hop, 'Implements ' + rule.name + ' in ' + para.name AS note,
         [{{id: 'impl:' + rule.uid + '->' + b.uid, type: 'IMPLEMENTED_IN', source: rule.uid,
           target: b.uid, props: i{{.*, derived: true, via: [para.name]}}}}] AS edges
}}
RETURN b{{.*, _label: labels(b)[0]}} AS n, hop, 'downstream' AS dir, note, edges
ORDER BY hop, b.name
LIMIT $limit"""


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    rules = [r for r in a.rows if r.label == "BusinessRule"]
    progs = [r for r in a.rows if r.label == "Program"]
    x = name(p["id"])
    if not rules:
        return f"No business rules relate to {x}."
    direct = sum(1 for r in rules if r.note.startswith(("Governs the", "Implemented in")))
    text = f"{plural(len(rules), 'business rule')} relate to {x}"
    if 0 < direct < len(rules):
        text += f": {direct} directly, {len(rules) - direct} through the data it holds or uses"
    text += "."
    if progs:
        text += f" They are implemented in {plural(len(progs), 'other program')}."
    return text


TEMPLATE = Template(
    intent="rules_for_table", title="Business rules for a table",
    params=(Param("id", "entity", "Table, column, data item or program", labels=LABELS),
            Param("limit", "int", "At most", default=140, lo=10, hi=140)),
    examples=("Which business rules relate to CUST_MASTER?", "Which rules apply to ACCT_BAL?",
              "Which rules does ACCTUPD implement?"),
    describe=lambda p, name: (f"Find the business rules that relate to {name(p['id'])}: rules "
                              f"that govern it directly or through the data it holds or uses, "
                              f"and the programs where each rule is implemented."),
    cypher=cypher, summarize=summarize, anchor="id")
