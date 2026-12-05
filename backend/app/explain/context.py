"""What an explanation may use (BUILD_PLAN 12): only these graph items, each with a short id.

One node -> the node, its neighbours (at most 6 per relationship type and direction, riskiest
first) and the totals per type, so "called by 28 programs" is a fact even when 6 are listed.
Several nodes (an answer) -> those nodes and the relationships among them.
Nodes get ids n1, n2…; relationships e1, e2…. The explainer cites these ids; grounding maps them
back to real ids for the evidence chips.
"""

from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from app.db.driver import run_read
from app.db.graphio import NODE, NotFound, parse_id, to_edge, to_node
from app.db.queries import edges_between
from app.models.explain import EvidenceRef
from app.models.graph import GraphEdge, GraphNode

PER_TYPE = 6
MAX_NODES = 40
SKIP_PROPS = {"uid", "communityId", "riskDepth", "riskFanIn", "riskFanOut", "riskRules",
              "riskSharedWrites", "riskUnresolved"}
IDENT = re.compile(r"\b[A-Z][A-Z0-9]*(?:[-_.][A-Z0-9]+)*\b")

EDGE = ("{id: elementId(r), type: type(r), source: startNode(r).uid, target: endNode(r).uid, "
        "props: properties(r)}")


@dataclass
class Context:
    focus: GraphNode | None
    nodes: dict[str, GraphNode]
    edges: list[GraphEdge]
    totals: dict[tuple[str, str], int] = field(default_factory=dict)  # (type, in|out) -> count
    refs: dict[str, EvidenceRef] = field(default_factory=dict)

    def __post_init__(self) -> None:
        for i, n in enumerate(self.nodes.values(), 1):
            self.refs[f"n{i}"] = EvidenceRef(ref=f"n{i}", kind="node", id=n.id, label=n.label,
                                             name=n.name, nodeIds=[n.id])
        for i, e in enumerate(self.edges, 1):
            s, t = self.nodes.get(e.source), self.nodes.get(e.target)
            self.refs[f"e{i}"] = EvidenceRef(
                ref=f"e{i}", kind="edge", id=e.id, label=e.type,
                name=f"{s.name if s else e.source} → {t.name if t else e.target}",
                nodeIds=[e.source, e.target], evidence=e.evidence, confidence=e.confidence)

    @property
    def node_ref(self) -> dict[str, str]:
        return {r.id: k for k, r in self.refs.items() if r.kind == "node"}

    @property
    def edge_ref(self) -> dict[str, str]:
        return {r.id: k for k, r in self.refs.items() if r.kind == "edge"}

    def prompt_block(self) -> str:
        """The data the LLM may use, one line per item."""
        nref = self.node_ref
        lines = []
        for k, r in self.refs.items():
            if r.kind == "node":
                n = self.nodes[r.id]
                props = {p: v for p, v in n.props.items() if p not in SKIP_PROPS and v != ""}
                lines.append(f"{k} {n.label} {n.name} {_props(props)}")
        if self.focus is not None:
            fk = nref.get(self.focus.id)
            for (t, d), c in sorted(self.totals.items()):
                arrow = f"{fk} -{t}-> ({c} in total)" if d == "out" else \
                    f"({c} in total) -{t}-> {fk}"
                lines.append(f"count {arrow}")
        for k, r in self.refs.items():
            if r.kind == "edge":
                e = next(x for x in self.edges if x.id == r.id)
                extra = {"confidence": e.confidence, "evidence": e.evidence, **e.props}
                lines.append(f"{k} {nref.get(e.source, '?')} -{e.type}-> "
                             f"{nref.get(e.target, '?')} {_props(extra)}")
        return "\n".join(lines)

    def known_names(self) -> set[str]:
        """Identifier-looking words that may appear in a sentence (they occur in the data)."""
        text = self.prompt_block() + " " + " ".join(n.name for n in self.nodes.values())
        return set(IDENT.findall(text)) | set(IDENT.findall(text.upper()))


def _props(p: dict[str, Any]) -> str:
    parts = []
    for k, v in p.items():
        if isinstance(v, str) and len(v) > 220:
            v = v[:220] + "…"
        parts.append(f"{k}: {v!r}" if isinstance(v, str) else f"{k}: {v}")
    return "{" + ", ".join(parts) + "}"


async def _load(ids: list[str]) -> dict[str, GraphNode]:
    by_label: dict[str, list[str]] = defaultdict(list)
    for i in ids:
        label, uid = parse_id(i)
        by_label[label].append(uid)
    found: dict[str, GraphNode] = {}
    for label, uids in by_label.items():  # label from the allow-list (parse_id)
        rows = await run_read(f"MATCH (n:{label}) WHERE n.uid IN $uids RETURN {NODE} AS n",
                              {"uids": uids})
        for r in rows:
            node = to_node(r["n"])
            found[node.id] = node
    return {i: found[i] for i in ids if i in found}  # keep the caller's order


async def neighbourhood(node_id: str) -> Context:
    label, uid = parse_id(node_id)
    nodes = await _load([uid])
    if not nodes:
        raise NotFound(f"No such node: {uid}")
    focus = nodes[uid]
    rows = await run_read(
        f"MATCH (a:{label} {{uid: $uid}})-[r]-(b) "
        "WITH a, r, b, type(r) AS t, CASE WHEN startNode(r) = a THEN 'out' ELSE 'in' END AS d "
        "ORDER BY coalesce(b.riskScore, 0) DESC, b.name "
        "WITH t, d, collect({r: r, b: b}) AS items "
        "UNWIND items[..$per] AS it WITH t, d, size(items) AS total, it.r AS r, it.b AS b "
        f"RETURN t, d, total, b{{.*, _label: labels(b)[0]}} AS n, {EDGE} AS e "
        "ORDER BY t, d", {"uid": uid, "per": PER_TYPE})
    edges: dict[str, GraphEdge] = {}
    totals: dict[tuple[str, str], int] = {}
    for r in rows:
        n = to_node(r["n"])
        nodes.setdefault(n.id, n)
        edges.setdefault(r["e"]["id"], to_edge(r["e"]))
        totals[(r["t"], r["d"])] = int(r["total"])
    return Context(focus=focus, nodes=nodes, edges=list(edges.values()), totals=totals)


async def answer_context(ids: list[str]) -> Context:
    ids = list(dict.fromkeys(ids))[:MAX_NODES]
    nodes = await _load(ids)
    if not nodes:
        raise NotFound("None of those items exist")
    links = await edges_between(tuple(nodes), True, 120)
    for n in links.nodes:  # the `?` targets of unresolved calls
        nodes.setdefault(n.id, n)
    return Context(focus=None, nodes=nodes, edges=links.edges)


async def build_context(ids: list[str]) -> Context:
    for i in ids:
        parse_id(i)  # every id is checked (422) before any query runs
    return await (neighbourhood(ids[0]) if len(ids) == 1 else answer_context(ids))
