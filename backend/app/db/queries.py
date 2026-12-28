"""Parameterised read queries behind the core endpoints (Phase 2).

Every query goes through `run_read` (read transaction + timeout). Only allow-listed labels and
relationship types are ever placed in query text; every value is a parameter.
"""

from __future__ import annotations

import re

from neo4j.exceptions import ClientError
from rapidfuzz import fuzz

from app.config import get_settings
from app.db.cache import cached
from app.db.driver import run_read
from app.db.graphio import (
    LABELS,
    NODE,
    NotFound,
    context_for,
    parse_id,
    to_edge,
    to_node,
)
from app.db.source import resolve_source
from app.models.graph import (
    CountItem,
    GraphEdge,
    GraphNode,
    GraphPayload,
    KnowledgeCard,
    NodeDetail,
    RelationCount,
    RiskBreakdown,
    RiskFactor,
    SchemaSummary,
    SearchHit,
)

EDGE = "{id: elementId(r), type: type(r), source: a.uid, target: b.uid, props: properties(r)}"

# What "one level down" means for each label: (relationship, child label).
CHILDREN: dict[str, tuple[tuple[str, str], ...]] = {
    "System": (("HAS_DOMAIN", "Domain"),),
    "Domain": (("HAS_MODULE", "Module"),),
    "Module": (("CONTAINS", "Program"),),
    "Program": (("CONTAINS", "Paragraph"),),
    "Paragraph": (("USES_FIELD", "Field"),),
    "Copybook": (("DEFINES", "Field"),),
    "Table": (("HAS_COLUMN", "Column"),),
}

RISK_FACTORS = (  # (property suffix, label, raw property, weight)
    ("riskFanIn", "Callers (fan-in)", "fanIn", 25),
    ("riskFanOut", "Programs called (fan-out)", "fanOut", 15),
    ("riskDepth", "Call depth downstream", "maxDepth", 15),
    ("riskRules", "Business rules touched", "rulesTouched", 15),
    ("riskSharedWrites", "Shared tables written", "sharedTableWrites", 15),
    ("riskUnresolved", "Unresolved calls", "unresolvedOut", 15),
)


def clamp_limit(limit: int) -> int:
    return max(1, min(limit, get_settings().max_limit))


DATASET_LABELS = {
    "synthetic": "Synthetic Demo Bank",
    "carddemo": "AWS CardDemo (Real COBOL)",
}


def infer_dataset(source: str | None, name: str | None) -> tuple[str | None, str | None]:
    """Resolve the active dataset key and display label from System node properties."""
    src = (source or "").strip().lower()
    if not src and name:
        upper = name.upper()
        if "CARDDEMO" in upper:
            src = "carddemo"
        elif "LEGACY-BANK" in upper:
            src = "synthetic"
        else:
            src = name.strip().lower()
    if not src:
        return None, None
    return src, DATASET_LABELS.get(src, name or src)


async def active_dataset() -> tuple[str | None, str | None]:
    rows = await run_read("MATCH (s:System) RETURN s.source AS source, s.name AS name LIMIT 1")
    if not rows:
        return None, None
    return infer_dataset(rows[0].get("source"), rows[0].get("name"))


# ---------------------------------------------------------------------------------- schema
@cached(ttl=300)
async def schema() -> SchemaSummary:
    labels = await run_read("MATCH (n) WHERE NOT n:LLFlow "
                            "RETURN labels(n)[0] AS name, count(*) AS count "
                            "ORDER BY count DESC")
    rels = await run_read("MATCH (a)-[r]->(b) WHERE NOT a:LLFlow AND NOT b:LLFlow "
                          "RETURN type(r) AS name, count(*) AS count "
                          "ORDER BY count DESC")
    try:
        await run_read("RETURN gds.version() AS v")
        gds = True
    except ClientError:
        gds = False
    method = await run_read(
        "MATCH (s:System) RETURN s.communityMethod AS m, s.source AS source, s.name AS name LIMIT 1"
    )
    ds_key, ds_label = (
        infer_dataset(method[0].get("source"), method[0].get("name")) if method else (None, None)
    )
    return SchemaSummary(
        labels=[CountItem(**r) for r in labels],
        relationshipTypes=[CountItem(**r) for r in rels],
        nodeCount=sum(r["count"] for r in labels),
        relationshipCount=sum(r["count"] for r in rels),
        gdsAvailable=gds,
        communityMethod=method[0]["m"] if method else None,
        dataset=ds_key,
        datasetLabel=ds_label,
    )


# ---------------------------------------------------------------------------------- search
def lucene_query(q: str) -> str | None:
    """Turn what the user typed into a safe Lucene query: every word is a prefix (or fuzzy
    match for longer words), all words must match. Special characters are dropped.
    "CUST-ACCT" also tries "cust_acct*", because the index keeps a DB2 name such as
    `cust_acct_no` as one token (it never matches "cust* AND acct*")."""
    words = [w.lower() for w in re.findall(r"[A-Za-z0-9]+", q)]
    if not words:
        return None
    parts = [f"({w}* OR {w}~1)" if len(w) >= 4 else f"{w}*" for w in words[:6]]  # 1 typo max
    query = " AND ".join(parts)
    if len(words) > 1:
        query = f"({query}) OR {'_'.join(words[:6])}*"
    return query


SHORT = 3  # queries shorter than this skip the index (a 1-letter prefix expands to everything)
NAME_PROPS = ("copybook", "table", "type", "module", "program", "domain", "schema", "text",
              "schedule", "description")


@cached(ttl=300)
async def all_names() -> list[dict]:
    """Every named node with just what search results show. ~3.5k small rows, cached."""
    props = ", ".join(f".{p}" for p in NAME_PROPS)
    return await run_read(f"MATCH (n) WHERE n.name IS NOT NULL "
                          f"RETURN n{{.uid, .name, {props}, _label: labels(n)[0]}} AS n")


def _rank(needle: str, rows: list[tuple[dict, float]], limit: int) -> list[SearchHit]:
    hits: list[tuple[tuple[int, float, float, str], SearchHit]] = []
    for props, score in rows:
        label, uid, name = props["_label"], props["uid"], str(props.get("name", ""))
        lowered = name.lower()
        tier = 0 if lowered == needle else 1 if lowered.startswith(needle) else 2
        ratio = fuzz.WRatio(needle, lowered)
        hit = SearchHit(id=uid, label=label, name=name, context=context_for(label, props),
                        score=round(ratio / 100, 3))
        hits.append(((tier, -ratio, -score, name), hit))
    hits.sort(key=lambda t: t[0])
    return [h for _, h in hits[:limit]]


@cached(ttl=60, maxsize=512)  # type-ahead repeats itself (backspace, retype)
async def search(q: str, types: tuple[str, ...], limit: int) -> list[SearchHit]:
    needle = q.strip().lower()
    if len(re.sub(r"[^a-z0-9]", "", needle)) < SHORT:
        key = re.sub(r"[^a-z0-9_-]", "", needle)
        if not key:
            return []
        rows = [(n["n"], 1.0) for n in await all_names()
                if (not types or n["n"]["_label"] in types)
                and str(n["n"]["name"]).lower().startswith(key)]
        return _rank(needle, rows, limit)
    query = lucene_query(q)
    if query is None:
        return []
    rows = await run_read(
        f"CALL db.index.fulltext.queryNodes('entityNames', $query, {{limit: $fetch}}) "
        f"YIELD node AS n, score WHERE size($types) = 0 OR labels(n)[0] IN $types "
        f"RETURN {NODE} AS n, score",
        # The index can't filter by label, so with a type filter look deeper before filtering.
        {"query": query, "fetch": get_settings().max_limit if types else limit * 4,
         "types": list(types)})
    return _rank(needle, [(dict(r["n"]), r["score"]) for r in rows], limit)


# ---------------------------------------------------------------------------------- overview
@cached(ttl=300)
async def overview(level: str, domain: str | None) -> GraphPayload:
    if level == "domain":
        nodes = await run_read(
            "MATCH (d:Domain) "
            "OPTIONAL MATCH (d)-[:HAS_MODULE]->(:Module)-[:CONTAINS]->(p:Program) "
            "WITH d, max(p.riskScore) AS riskMax "
            "RETURN d{.*, _label: 'Domain', riskMax: coalesce(riskMax, 0)} AS n ORDER BY d.name")
        edges = await run_read(
            "MATCH (da:Domain)-[:HAS_MODULE]->(:Module)-[d:DEPENDS_ON]->(:Module)"
            "<-[:HAS_MODULE]-(db:Domain) WHERE da <> db "
            "RETURN da.uid AS source, db.uid AS target, sum(d.weight) AS weight, "
            "sum(d.inferredCount) AS inferred, sum(d.unresolvedCount) AS unresolved "
            "ORDER BY source, target")
        out_edges = [GraphEdge(
            id=f"{e['source']}->{e['target']}", type="DEPENDS_ON", source=e["source"],
            target=e["target"],
            confidence="certain" if e["inferred"] + e["unresolved"] == 0 else "inferred",
            evidence=f"derived from {e['weight']} cross-module dependencies",
            props={"weight": e["weight"], "inferredCount": e["inferred"],
                   "unresolvedCount": e["unresolved"]}) for e in edges]
        parents = {}
    else:
        where = "WHERE m.domain = $domain" if domain else ""
        nodes = await run_read(
            f"MATCH (m:Module) {where} "
            "OPTIONAL MATCH (m)-[:CONTAINS]->(p:Program) WITH m, max(p.riskScore) AS riskMax "
            "RETURN m{.*, _label: 'Module', riskMax: coalesce(riskMax, 0)} AS n ORDER BY m.name",
            {"domain": domain})
        edge_rows = await run_read(
            "MATCH (a:Module)-[r:DEPENDS_ON]->(b:Module) "
            f"WHERE $domain IS NULL OR (a.domain = $domain AND b.domain = $domain) "
            f"RETURN {EDGE} AS e ORDER BY a.uid, b.uid", {"domain": domain})
        out_edges = [to_edge(r["e"]) for r in edge_rows]
        parents = {r["n"]["uid"]: f"Domain:{r['n']['domain']}" for r in nodes}
    payload_nodes = [to_node(r["n"], parent=parents.get(r["n"]["uid"])) for r in nodes]
    return GraphPayload(nodes=payload_nodes, edges=out_edges, totalAvailable=len(payload_nodes))


# ---------------------------------------------------------------------------------- expand
async def _exists(label: str, uid: str) -> None:
    rows = await run_read(f"MATCH (n:{label} {{uid: $uid}}) RETURN count(n) AS c", {"uid": uid})
    if not rows[0]["c"]:
        raise NotFound(f"No such node: {uid}")


@cached(ttl=300)
async def expand(node_id: str, child_type: str | None, limit: int, offset: int) -> GraphPayload:
    label, uid = parse_id(node_id)
    await _exists(label, uid)
    options = [(rel, child) for rel, child in CHILDREN.get(label, ())
               if child_type in (None, child)]
    if not options:
        return GraphPayload()
    nodes: list[GraphNode] = []
    edges: list[GraphEdge] = []
    total = 0
    for rel, child in options:
        total_rows = await run_read(
            f"MATCH (a:{label} {{uid: $uid}})-[:{rel}]->(b:{child}) RETURN count(b) AS c",
            {"uid": uid})
        total += total_rows[0]["c"]
        rows = await run_read(
            f"MATCH (a:{label} {{uid: $uid}})-[r:{rel}]->(b:{child}) "
            f"WITH a, r, b ORDER BY b.name SKIP $offset LIMIT $limit "
            f"RETURN b{{.*, _label: '{child}'}} AS n, {EDGE} AS e",
            {"uid": uid, "offset": offset, "limit": limit})
        for r in rows:
            nodes.append(to_node(r["n"], parent=uid))
            edges.append(to_edge(r["e"]))
    return GraphPayload(nodes=nodes, edges=edges, totalAvailable=total,
                        truncated=offset + len(nodes) < total)


# ---------------------------------------------------------------------------------- neighbors
async def neighbors(node_id: str, rel_types: tuple[str, ...], direction: str,
                    limit: int) -> GraphPayload:
    label, uid = parse_id(node_id)
    await _exists(label, uid)
    types = f":{'|'.join(rel_types)}" if rel_types else ""
    pattern = {"out": f"(a)-[r{types}]->(b)", "in": f"(a)<-[r{types}]-(b)",
               "both": f"(a)-[r{types}]-(b)"}[direction]
    total = (await run_read(f"MATCH (a:{label} {{uid: $uid}}) MATCH {pattern} "
                            f"RETURN count(r) AS c", {"uid": uid}))[0]["c"]
    rows = await run_read(
        f"MATCH (a:{label} {{uid: $uid}}) MATCH {pattern} "
        f"WITH a, r, b ORDER BY type(r), b.name LIMIT $limit "
        f"RETURN b{{.*, _label: labels(b)[0]}} AS n, "
        f"{{id: elementId(r), type: type(r), source: startNode(r).uid, "
        f"target: endNode(r).uid, props: properties(r)}} AS e, "
        f"startNode(r) = a AS outgoing", {"uid": uid, "limit": limit})
    nodes: dict[str, GraphNode] = {}
    edges: list[GraphEdge] = []
    for r in rows:
        node = to_node(r["n"], hop=1, direction="downstream" if r["outgoing"] else "upstream")
        nodes.setdefault(node.id, node)
        edges.append(to_edge(r["e"]))
    return GraphPayload(nodes=list(nodes.values()), edges=edges, totalAvailable=total,
                        truncated=len(rows) < total)


# ---------------------------------------------------------------------------------- edges
# Containment is drawn as nesting in the graph lens, so it is never returned as a line.
STRUCTURAL = ("HAS_DOMAIN", "HAS_MODULE", "CONTAINS")


async def edges_between(ids: tuple[str, ...], include_unknown: bool, limit: int) -> GraphPayload:
    """Relationships among the given (visible) nodes, plus, optionally, the `?` nodes their
    unresolved calls point to, so the UI can show what couldn't be worked out."""
    for node_id in ids:
        parse_id(node_id)  # validates every id before it reaches the query
    rows = await run_read(
        "MATCH (a) WHERE a.uid IN $ids MATCH (a)-[r]->(b) "
        "WHERE b.uid IN $ids AND NOT type(r) IN $structural "
        f"RETURN {EDGE} AS e ORDER BY e.source, e.target, e.type LIMIT $limit",
        {"ids": list(ids), "structural": list(STRUCTURAL), "limit": limit})
    edges = [to_edge(r["e"]) for r in rows]
    nodes: list[GraphNode] = []
    if include_unknown:
        unk = await run_read(
            "MATCH (a:Program) WHERE a.uid IN $ids MATCH (a)-[r:CALLS]->(b:Unknown) "
            f"RETURN b{{.*, _label: 'Unknown'}} AS n, {EDGE} AS e ORDER BY b.uid LIMIT $limit",
            {"ids": list(ids), "limit": limit})
        seen: set[str] = set()
        for r in unk:
            node = to_node(r["n"])
            if node.id not in seen:
                seen.add(node.id)
                nodes.append(node)
            edges.append(to_edge(r["e"]))
    return GraphPayload(nodes=nodes, edges=edges, totalAvailable=len(edges),
                        truncated=len(rows) >= limit)


# ---------------------------------------------------------------------------------- node
def risk_breakdown(p: dict) -> RiskBreakdown | None:
    if p.get("riskScore") is None:
        return None
    factors = [RiskFactor(key=raw, label=lbl, value=int(p.get(raw, 0)), weight=w,
                          contribution=round(float(p.get(prop, 0.0)), 1))
               for prop, lbl, raw, w in RISK_FACTORS]
    return RiskBreakdown(score=int(p["riskScore"]), band=p.get("riskBand", "low"),
                         factors=factors)


async def _program_card(uid: str, p: dict) -> KnowledgeCard:
    rows = await run_read(
        "MATCH (p:Program {uid: $uid}) RETURN "
        "[(p)-[:READS]->(t:Table) | t.name] AS reads, "
        "[(p)-[:WRITES]->(t:Table) | t.name] AS writes, "
        "[(p)-[:CONTAINS]->(:Paragraph)-[:USES_FIELD]->(f:Field) | f.name] AS fields, "
        "[(r:BusinessRule)-[:IMPLEMENTED_IN]->(:Paragraph)<-[:CONTAINS]-(p) | r.name] AS impl, "
        "[(p)-[:READS|WRITES]->(:Table)<-[:GOVERNS]-(r:BusinessRule) | r.name] AS gov, "
        "[(j:Job)-[:RUNS]->(p) | j.name] AS jobs, "
        "[(t:Transaction)-[:INVOKES]->(p) | t.name] AS txns", {"uid": uid})
    r = rows[0]
    return KnowledgeCard(
        purpose=p.get("summary"),
        inputs=sorted(set(r["reads"])) + [f"field {f}" for f in sorted(set(r["fields"]))[:10]],
        outputs=sorted(set(r["writes"])),
        rules=sorted(set(r["impl"]) | set(r["gov"])),
        jobs=sorted(set(r["jobs"])) + [f"transaction {t}" for t in sorted(set(r["txns"]))],
        owners={"module": p.get("module", ""), "domain": p.get("domain", "")},
        risk=risk_breakdown(p))


@cached(ttl=300)
async def node_detail(node_id: str) -> NodeDetail:
    label, uid = parse_id(node_id)
    rows = await run_read(
        f"MATCH (n:{label} {{uid: $uid}}) RETURN n{{.*, _label: '{label}'}} AS n", {"uid": uid})
    if not rows:
        raise NotFound(f"No such node: {uid}")
    props = rows[0]["n"]
    counts = await run_read(
        f"MATCH (n:{label} {{uid: $uid}})-[r]-() RETURN type(r) AS type, "
        f"CASE WHEN startNode(r) = n THEN 'out' ELSE 'in' END AS direction, count(*) AS count "
        f"ORDER BY type, direction", {"uid": uid})
    card = await _program_card(uid, props) if label == "Program" else None
    src = await resolve_source(label, uid, props)
    return NodeDetail(
        node=to_node(props), card=card,
        relationCounts=[RelationCount(**c) for c in counts],
        source=src.source, sourceFile=src.sourceFile,
        snippetStartLine=src.snippetStartLine,
        startLine=src.startLine, endLine=src.endLine,
        sourceUrl=src.sourceUrl,
    )


__all__ = ["LABELS", "schema", "search", "overview", "expand", "neighbors", "edges_between",
           "node_detail"]
