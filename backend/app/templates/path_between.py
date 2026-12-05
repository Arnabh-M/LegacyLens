"""path_between: how does A reach B. The shortest routes (up to 5 of the same length, at most
6 steps) along the directions data and control really flow. If A never reaches B, the route the
other way round (B reaches A) is shown instead and the answer says so."""

from __future__ import annotations

from typing import Any

from app.db.graphio import LABELS as ALL
from app.models.ask import AskAnswer
from app.templates.base import BadParams, Names, Param, Template, label_of

# Directed relationships that mean "flows to / leads to" (never structural shortcuts upward).
FLOW = "CALLS|READS|WRITES|RUNS|INVOKES|INCLUDES|DEFINES|CONTAINS|USES_FIELD|MAPS_TO|HAS_COLUMN"
ACCEPTED = tuple(sorted(ALL - {"System", "Domain", "Unknown"}))
ACTIVE = {"CALLS": "calls", "READS": "reads", "WRITES": "writes", "RUNS": "runs",
          "INVOKES": "starts", "INCLUDES": "includes", "DEFINES": "defines",
          "CONTAINS": "contains", "USES_FIELD": "uses", "MAPS_TO": "is stored in",
          "HAS_COLUMN": "has the column"}


def cypher(p: dict[str, Any]) -> str:
    if p["from"] == p["to"]:
        raise BadParams("Pick two different things to connect")
    a, z = label_of(p["from"]), label_of(p["to"])
    return f"""MATCH (a:{a} {{uid: $from}}), (z:{z} {{uid: $to}})
OPTIONAL MATCH fwd = allShortestPaths((a)-[:{FLOW}*..6]->(z))
WITH a, z, collect(fwd)[..5] AS fwds
OPTIONAL MATCH back = allShortestPaths((z)-[:{FLOW}*..6]->(a))
WITH fwds, collect(back)[..5] AS backs
WITH CASE WHEN size(fwds) > 0 THEN fwds ELSE backs END AS paths, size(fwds) = 0 AS reversed
UNWIND range(0, size(paths) - 1) AS k
WITH paths[k] AS p, k, reversed
UNWIND range(0, length(p)) AS i
WITH nodes(p)[i] AS b, i, k, reversed,
     CASE WHEN i = 0 THEN [] ELSE [relationships(p)[i - 1]] END AS rels
RETURN b{{.*, _label: labels(b)[0]}} AS n, i AS hop, 'downstream' AS dir, k AS route, reversed,
  [r IN rels | {{id: elementId(r), type: type(r), source: startNode(r).uid,
                target: endNode(r).uid, props: properties(r)}}] AS edges
ORDER BY k, i"""


def note(r: dict[str, Any]) -> str:
    if r["hop"] == 0:
        return "Start"
    e = (r.get("edges") or [{}])[0]
    return f"Step {r['hop']}: {ACTIVE.get(e.get('type', ''), 'links to')} it" \
        if e else f"Step {r['hop']}"


def summarize(a: AskAnswer, p: dict[str, Any], name: Names) -> str:
    x, y = name(p["from"]), name(p["to"])
    if not a.rows:
        return f"{x} doesn't reach {y}, and {y} doesn't reach {x}, within 6 steps."
    hops = max(r.hop for r in a.rows)
    chain = a.rows[:hops + 1]  # rows come route by route, so the first route is in order
    route = chain[0].name
    for i, (prev, cur) in enumerate(zip(chain, chain[1:], strict=False)):
        e = next((e for e in a.edges if e.source == prev.id and e.target == cur.id), None)
        verb = ACTIVE.get(e.type, "links to") if e else "leads to"
        route += f"{', which' if i else ''} {verb} {cur.name}"
    if chain[0].id != p["from"]:
        lead = f"{x} doesn't reach {y}, but {y} reaches {x} in {hops} steps: "
    else:
        lead = f"{x} reaches {y} in {hops} step{'s' if hops != 1 else ''}: "
    more = " Other routes of the same length are drawn too." if len(a.rows) > hops + 1 else ""
    return f"{lead}{route}.{more}"


TEMPLATE = Template(
    intent="path_between", title="How one thing reaches another",
    params=(Param("from", "entity", "From", labels=ACCEPTED),
            Param("to", "entity", "To", labels=ACCEPTED)),
    examples=("How does LNCALC01 reach CUST_MASTER?", "How does ACCTUPD reach TXN_HIST?",
              "What is the path from PAYPOST to ACCT_BAL?"),
    describe=lambda p, name: (f"Find the shortest routes (at most 6 steps) by which "
                              f"{name(p['from'])} reaches {name(p['to'])}, following calls, reads, "
                              f"writes, includes and data mappings in the direction they flow. "
                              f"If there is none, look the other way round."),
    cypher=cypher, summarize=summarize, note=note)
