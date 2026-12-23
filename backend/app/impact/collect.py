"""Shared pieces of both impact modes: the growing result set, the summary and the SSE events."""

from __future__ import annotations

import json
from collections import Counter
from typing import Any

from pydantic import BaseModel

from app.models.graph import GraphEdge, GraphNode, UnresolvedCall
from app.models.impact import ImpactHop, ImpactSummary
from app.models.verify import VerifiedCall

# Projections used by the impact queries (labels/rel types are never taken from the request).
NODE_B = "b{.*, _label: labels(b)[0]}"
EDGE_R = ("{id: elementId(r), type: type(r), source: startNode(r).uid, "
          "target: endNode(r).uid, props: properties(r)}")

PLAIN = {"Program": ("program", "programs"), "Table": ("table", "tables"),
         "BusinessRule": ("rule", "rules"), "Job": ("batch job", "batch jobs"),
         "Transaction": ("transaction", "transactions"), "Copybook": ("copybook", "copybooks"),
         "Field": ("field", "fields"), "Column": ("column", "columns"),
         "Paragraph": ("paragraph", "paragraphs"), "Module": ("module", "modules")}


def plural(n: int, label: str) -> str:
    one, many = PLAIN.get(label, (label.lower(), label.lower() + "s"))
    return f"{n} {one if n == 1 else many}"


class Collector:
    """Nodes (first hop wins) and edges seen so far. Edges are kept only when both ends are in."""

    def __init__(self, start: GraphNode) -> None:
        self.start = start
        self.nodes: dict[str, GraphNode] = {start.id: start}
        self.edges: dict[str, GraphEdge] = {}
        self.unresolved: dict[str, UnresolvedCall] = {}
        self.verified: list[VerifiedCall] = []  # calls an expert resolved (D-078)

    def add_node(self, node: GraphNode) -> bool:
        if node.id in self.nodes:
            return False
        self.nodes[node.id] = node
        return True

    def add_edge(self, edge: GraphEdge) -> bool:
        if edge.id in self.edges or edge.source not in self.nodes or edge.target not in self.nodes:
            return False
        self.edges[edge.id] = edge
        return True

    def hop(self, hop: int, of: int, nodes: list[GraphNode], edges: list[GraphEdge],
            truncated: bool = False) -> ImpactHop:
        return ImpactHop(hop=hop, of=of, nodes=nodes, edges=edges, truncated=truncated)

    def summary(self, text: str = "") -> ImpactSummary:
        others = [n for n in self.nodes.values() if n.id != self.start.id]
        by_label = Counter(n.label for n in others)
        conf = Counter(e.confidence for e in self.edges.values())
        total = sum(conf.values())
        s = ImpactSummary(
            byLabel=dict(sorted(by_label.items())),
            upstream=sum(1 for n in others if n.direction == "upstream"),
            downstream=sum(1 for n in others if n.direction == "downstream"),
            # `?` stubs sit one hop past their caller; they don't count as distance reached.
            maxHop=max((n.hop or 0 for n in others if n.label != "Unknown"), default=0),
            certainEdges=conf["certain"], inferredEdges=conf["inferred"],
            unresolvedEdges=conf["unresolved"],
            certainShare=round(conf["certain"] / total, 3) if total else 1.0,
            text=text)
        if not text:
            parts = [plural(c, lbl) for lbl, c in by_label.most_common() if lbl != "Unknown"]
            s.text = (f"{', '.join(parts) or 'Nothing'} reached within {s.maxHop} "
                      f"hop{'s' if s.maxHop != 1 else ''}.")
            if self.unresolved:
                n = len(self.unresolved)
                s.text += f" {n} call{' ' if n == 1 else 's '}couldn't be resolved."
        return s


def unresolved_from(row: dict[str, Any]) -> UnresolvedCall:
    """A CALLS edge to an :Unknown node, as a "What we couldn't resolve" entry."""
    e, u = row["e"], row["u"]
    return UnresolvedCall(edgeId=e["id"], from_=row["from"], hint=u.get("hint") or u["name"],
                          kind=u.get("kind") or "dynamic_call",
                          evidence=e["props"].get("evidence", ""))


def sse(event: str, data: BaseModel | dict[str, Any]) -> str:
    body = data.model_dump_json(by_alias=True) if isinstance(data, BaseModel) else json.dumps(data)
    return f"event: {event}\ndata: {body}\n\n"
