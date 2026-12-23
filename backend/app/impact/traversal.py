"""Generic impact traversal (BUILD_PLAN 11.1), one query per hop so results can stream.

Downstream = what the component affects (calls, writes, includes, governed-by rules, readers of
what it writes). Upstream = what it depends on (callers, jobs and transactions that start it,
tables it reads and the programs that feed them). Every node gets the shortest `hop` at which it
was reached and its `direction`. Unresolved calls are always collected, never dropped.
"""

from __future__ import annotations

from collections.abc import AsyncIterator
from typing import Any

from app.config import get_settings
from app.db.driver import run_read
from app.db.graphio import NotFound, parse_id, to_edge, to_node
from app.db.queries import risk_breakdown
from app.impact import actions, tier
from app.impact.collect import EDGE_R, NODE_B, Collector, unresolved_from
from app.models.graph import GraphEdge, GraphNode
from app.models.impact import ImpactHop, ImpactResult, UnresolvedEvent
from app.models.verify import VerifiedCall

# (relationship, outgoing from the current node?, label of the next node or None for any)
Step = tuple[str, bool, str | None]

DOWN: dict[str, list[Step]] = {
    "Program": [("CALLS", True, None), ("WRITES", True, "Table"), ("INCLUDES", True, "Copybook")],
    "Copybook": [("DEFINES", True, "Field")],
    "Paragraph": [("USES_FIELD", True, "Field")],
    "Field": [("MAPS_TO", True, "Column"), ("GOVERNS", False, "BusinessRule")],
    "Column": [("HAS_COLUMN", False, "Table")],
    "Table": [("GOVERNS", False, "BusinessRule"), ("READS", False, "Program")],
    "Job": [("RUNS", True, "Program")],
    "Transaction": [("INVOKES", True, "Program")],
    "Module": [("DEPENDS_ON", True, "Module")],
    "BusinessRule": [("GOVERNS", True, None), ("IMPLEMENTED_IN", True, "Paragraph")],
}
UP: dict[str, list[Step]] = {
    "Program": [("CALLS", False, "Program"), ("RUNS", False, "Job"),
                ("INVOKES", False, "Transaction"), ("READS", True, "Table")],
    "Table": [("WRITES", False, "Program")],
    "Field": [("DEFINES", False, "Copybook"), ("USES_FIELD", False, "Paragraph")],
    "Paragraph": [("CONTAINS", False, "Program")],
    "Copybook": [("INCLUDES", False, "Program")],
    "Column": [("MAPS_TO", False, "Field")],
    "Module": [("DEPENDS_ON", False, "Module")],
}
# A copybook defines dozens of fields: list them only when the copybook itself is the start,
# not for every copybook a program happens to include (D-031).
START_ONLY = {("down", "Copybook", "DEFINES")}
DIRS = {"up": ("up",), "down": ("down",), "both": ("down", "up")}
NAMES = {"up": "upstream", "down": "downstream"}


def step_query(label: str, steps: list[Step]) -> str:
    """One read query for a whole frontier of `label` nodes. Only allow-listed names go in."""
    branches = []
    for rel, out, target in steps:
        b = f"(b:{target})" if target else "(b)"
        pattern = f"(a)-[r:{rel}]->{b}" if out else f"(a)<-[r:{rel}]-{b}"
        branches.append(f"MATCH {pattern} RETURN r, b")
    return (f"MATCH (a:{label}) WHERE a.uid IN $ids "
            f"CALL (a) {{ {' UNION ALL '.join(branches)} }} "
            "WITH a, r, b WHERE $inferred OR coalesce(r.confidence, 'certain') <> 'inferred' "
            f"RETURN a.uid AS from, {NODE_B} AS n, {EDGE_R} AS e "
            "ORDER BY coalesce(b.riskScore, 0) DESC, b.name")


async def load_start(node_id: str) -> GraphNode:
    label, uid = parse_id(node_id)
    rows = await run_read(f"MATCH (b:{label} {{uid: $uid}}) RETURN {NODE_B} AS n", {"uid": uid})
    if not rows:
        raise NotFound(f"No such node: {uid}")
    return to_node(rows[0]["n"], hop=0)


async def _expand(direction: str, frontier: dict[str, str], hop: int, rel_types: set[str],
                  inferred: bool) -> list[dict[str, Any]]:
    """Rows for one hop in one direction. `frontier` maps uid -> label."""
    by_label: dict[str, list[str]] = {}
    for uid, label in frontier.items():
        by_label.setdefault(label, []).append(uid)
    table = DOWN if direction == "down" else UP
    rows: list[dict[str, Any]] = []
    for label, ids in sorted(by_label.items()):
        steps = [s for s in table.get(label, [])
                 if (not rel_types or s[0] in rel_types)
                 and (hop == 1 or (direction, label, s[0]) not in START_ONLY)]
        if steps:
            rows += await run_read(step_query(label, steps), {"ids": ids, "inferred": inferred})
    return rows


async def stream(node_id: str, direction: str = "both", max_depth: int = 3,
                 rel_types: tuple[str, ...] = (), include_inferred: bool = True,
                 limit: int | None = None,
                 ) -> AsyncIterator[ImpactHop | UnresolvedEvent | ImpactResult]:
    """Yield one ImpactHop per depth, the unresolved calls, then the full ImpactResult."""
    cap = limit or get_settings().max_limit
    start = await load_start(node_id)
    col = Collector(start)
    frontiers = {d: {start.id: start.label} for d in DIRS[direction]}
    visited = {d: {start.id} for d in DIRS[direction]}
    wanted = set(rel_types)
    truncated, cut = False, 0
    for hop in range(1, max_depth + 1):
        new_nodes: list[GraphNode] = []
        new_edges: list[GraphEdge] = []
        pending_edges: list[GraphEdge] = []
        for d in DIRS[direction]:
            rows = await _expand(d, frontiers[d], hop, wanted, include_inferred)
            nxt: dict[str, str] = {}
            for r in rows:
                node = to_node(r["n"], hop=hop, direction=NAMES[d])
                if node.id not in col.nodes:
                    if len(col.nodes) >= cap:
                        truncated, cut = True, cut + 1
                        continue
                    col.add_node(node)
                    new_nodes.append(node)
                if node.id not in visited[d] and node.label != "Unknown":
                    visited[d].add(node.id)
                    nxt[node.id] = node.label
                pending_edges.append(to_edge(r["e"]))
            frontiers[d] = nxt
        for e in pending_edges:
            if col.add_edge(e):
                new_edges.append(e)
        yield col.hop(hop, max_depth, new_nodes, new_edges, truncated)
        if truncated or not any(frontiers.values()):
            break

    yield await collect_unresolved(col)
    summary = col.summary()
    yield ImpactResult(
        start=start, mode="generic", nodes=list(col.nodes.values()),
        edges=list(col.edges.values()), unresolved=list(col.unresolved.values()),
        truncated=truncated, totalAvailable=len(col.nodes) + cut,
        summary=summary, risk=risk_breakdown(start.props),
        actions=tier.with_tier(actions.for_generic(start, col.nodes.values(), col.edges,
                                                   col.unresolved.values(), summary.maxHop),
                               col.nodes.values()),
        verified=col.verified)


async def collect_unresolved(col: Collector) -> UnresolvedEvent:
    """Unresolved calls from every program in the result, with their `?` nodes (D-032)."""
    programs = [n.id for n in col.nodes.values() if n.label == "Program"]
    if not programs:
        return UnresolvedEvent()
    col.verified = [VerifiedCall(**r) for r in await run_read(Q_VERIFIED, {"ids": programs})]
    rows = await run_read(
        "MATCH (a:Program)-[r:CALLS]->(b:Unknown) WHERE a.uid IN $ids "
        f"RETURN a.uid AS from, a.name AS fromName, {NODE_B} AS n, {EDGE_R} AS e, "
        "properties(b) AS u ORDER BY a.name, b.uid", {"ids": programs})
    added: list[GraphNode] = []
    links: list[GraphEdge] = []
    for r in rows:
        caller = col.nodes[r["from"]]
        node = to_node(r["n"], hop=(caller.hop or 0) + 1, direction=caller.direction or
                       "downstream")
        if col.add_node(node):
            added.append(node)
        edge = to_edge(r["e"])
        if col.add_edge(edge):
            links.append(edge)
        call = unresolved_from({**r, "from": r["fromName"]})
        col.unresolved[call.edgeId] = call
    return UnresolvedEvent(unresolved=list(col.unresolved.values()), verified=col.verified,
                           nodes=added, edges=links)


# Calls an expert resolved (D-078), from the programs in a result: the audit trail.
Q_VERIFIED = (
    "MATCH (a:Program)-[r:CALLS]->(b:Program) WHERE a.uid IN $ids AND r.verified = true "
    "RETURN a.name AS source, b.name AS target, coalesce(r.wasHint, r.wasName, '') AS hint, "
    "coalesce(r.evidence, '') AS evidence, coalesce(r.verifiedBy, '') AS expert, "
    "coalesce(r.verifyReason, '') AS reason, coalesce(r.verifiedAt, '') AS verifiedAt "
    "ORDER BY a.name, b.name")


async def run(node_id: str, direction: str, max_depth: int, rel_types: tuple[str, ...],
              include_inferred: bool, limit: int | None = None) -> ImpactResult:
    result: ImpactResult | None = None
    async for item in stream(node_id, direction, max_depth, rel_types, include_inferred, limit):
        if isinstance(item, ImpactResult):
            result = item
    assert result is not None
    return result
