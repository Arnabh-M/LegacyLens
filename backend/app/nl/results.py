"""Any validated query's records -> an AskAnswer (D-052).

Template queries return a fixed row shape; an LLM query can return anything. So:
  * nodes, relationships and paths anywhere in a record go on the answer map;
  * the first node column of each record becomes a line of the results list, with the record's
    other plain values as its note ("tables: 4");
  * plain values also form a table (columns as the query named them), shown in the drawer.
Paths are drawn along their order (start in the middle); otherwise the System node is the centre
and the listed nodes sit one band out, other nodes two.
"""

from __future__ import annotations

from typing import Any

from neo4j.graph import Node, Path, Relationship

from app.db import queries
from app.models.ask import AnswerRow, AnswerTable, AskAnswer
from app.models.graph import GraphEdge, GraphNode
from app.templates.base import ANSWER_CAP, plural, system_node

TABLE_ROWS = 300


def _node(n: Node, hop: int) -> GraphNode | None:
    props = dict(n.items())
    uid = props.pop("uid", None)
    if not uid:
        return None
    label = next(iter(n.labels), "Unknown")
    return GraphNode(id=uid, label=label, name=str(props.get("name", uid)), props=props, hop=hop,
                     direction="downstream")


def _edge(r: Relationship) -> GraphEdge | None:
    if r.start_node is None or r.end_node is None:
        return None
    s, t = r.start_node.get("uid"), r.end_node.get("uid")
    if not s or not t:
        return None
    props = dict(r.items())
    return GraphEdge(id=r.element_id, type=r.type, source=s, target=t,
                     confidence=props.pop("confidence", "certain"),
                     evidence=str(props.pop("evidence", "")), props=props)


def _cell(v: Any) -> Any:
    """A value as the table shows it."""
    if isinstance(v, Node):
        uid = v.get("uid")
        return {"id": uid, "label": next(iter(v.labels), ""), "name": v.get("name", uid)}
    if isinstance(v, Relationship):
        return {"type": v.type, "evidence": v.get("evidence", "")}
    if isinstance(v, Path):
        return " → ".join(str(n.get("name", "?")) for n in v.nodes)
    if isinstance(v, list):
        return [_cell(x) for x in v[:20]]
    if isinstance(v, dict):
        return {str(k): _cell(x) for k, x in list(v.items())[:12]}
    if v is None or isinstance(v, bool | int | float | str):
        return v
    return str(v)  # dates, points…


def _short(v: Any) -> str:
    if isinstance(v, float):
        return f"{v:.2f}".rstrip("0").rstrip(".")
    if isinstance(v, list):
        return ", ".join(_short(x) for x in v[:5]) + (" …" if len(v) > 5 else "")
    return str(v)


async def to_answer(keys: list[str], rows: list[list[Any]], more: bool, cypher: str,
                    params: dict[str, Any], interpretation: str) -> AskAnswer:
    nodes: dict[str, GraphNode] = {}
    edges: dict[str, GraphEdge] = {}
    listed: list[AnswerRow] = []
    path_start: GraphNode | None = None

    def add(n: Node, hop: int) -> GraphNode | None:
        g = nodes.get(n.get("uid") or "")
        if g is None and len(nodes) < ANSWER_CAP:
            g = _node(n, hop)
            if g:
                nodes[g.id] = g
        elif g is not None and hop < (g.hop or 0):
            g.hop = hop
        return g

    def walk(v: Any) -> None:
        nonlocal path_start
        if isinstance(v, Path):
            for i, n in enumerate(v.nodes):
                g = add(n, i)
                if i == 0 and path_start is None:
                    path_start = g
            for r in v.relationships:
                if e := _edge(r):
                    edges.setdefault(e.id, e)
        elif isinstance(v, Relationship):
            for n in (v.start_node, v.end_node):
                if n is not None:
                    add(n, 2)
            if e := _edge(v):
                edges.setdefault(e.id, e)
        elif isinstance(v, Node):
            add(v, 2)
        elif isinstance(v, list):
            for x in v[:50]:
                walk(x)

    for rec in rows:
        first = next((i for i, v in enumerate(rec) if isinstance(v, Node)), None)
        if first is not None:
            g = add(rec[first], 1)
            if g and all(r.id != g.id for r in listed):
                note = ", ".join(f"{k}: {_short(v)}" for k, v in zip(keys, rec, strict=False)
                                 if not isinstance(v, Node | Relationship | Path)
                                 and not (isinstance(v, list) and v
                                          and isinstance(v[0], Node | Relationship | Path)))
                risk = g.props.get("riskScore")
                listed.append(AnswerRow(id=g.id, label=g.label, name=g.name, hop=1, note=note,
                                        riskScore=int(risk) if risk is not None else None))
        for v in rec:
            walk(v)

    anchor = path_start
    if anchor is None and nodes:
        anchor = await system_node()
        nodes = {anchor.id: anchor, **nodes}
    if nodes:  # draw the links among what the query returned
        ids = tuple(i for i in nodes if not i.startswith("System:"))
        if ids:
            extra = await queries.edges_between(ids, False, 400)
            for e in extra.edges:
                edges.setdefault(e.id, e)
    kept = [e for e in edges.values() if e.source in nodes and e.target in nodes]
    table = AnswerTable(columns=keys, rows=[[_cell(v) for v in rec] for rec in rows[:TABLE_ROWS]])
    n = len(rows)
    by_label: dict[str, int] = {}
    for r in listed:
        by_label[r.label] = by_label.get(r.label, 0) + 1
    parts = ", ".join(plural(c, lbl.lower()) for lbl, c in sorted(by_label.items(),
                                                                   key=lambda x: -x[1]))
    summary = (f"The query returned {plural(n, 'row')}{f' ({parts})' if parts else ''}"
               f"{', and more that were cut off at the limit' if more else ''}.")
    if n == 0:
        summary = "The query ran but found nothing. Check the Cypher: the AI may have " \
                  "misread the question."
    return AskAnswer(intent="llm", title="AI-written query", anchor=anchor,
                     interpretation=interpretation, answerSummary=summary,
                     nodes=list(nodes.values()), edges=kept, rows=listed, cypher=cypher,
                     params=params, runAs="answer", table=table, truncated=more,
                     totalAvailable=len(listed))
