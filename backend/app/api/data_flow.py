"""Read-only data-flow API. Raw graph walks cannot establish value provenance."""

from collections import Counter
from dataclasses import asdict
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from starlette.concurrency import run_in_threadpool

from app import flow
from app.db import driver
from app.models import data_flow as m

router = APIRouter(prefix="/data-flow", tags=["data-flow"])
Limit = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0, le=100000)]
Program = Annotated[str | None, Query(max_length=128)]
Symbol = Annotated[str | None, Query(max_length=1024)]

MARKER = """
MATCH (s:System)
OPTIONAL MATCH (m:LLFlow:FlowSnapshot {owner:$owner})
WHERE m.anchor=elementId(s)
RETURN s.uid AS system,s.source AS dataset,m.checksum AS checksum,m.revision AS revision
LIMIT 2
"""


async def snapshot():
    if not driver.is_configured():
        return None
    active = driver.get_driver()
    rows = await driver.run_read(MARKER, {"owner": flow.OWNER})
    if len(rows) != 1 or not rows[0]["checksum"]:
        return None
    result = await run_in_threadpool(flow.current, rows[0])
    return result if driver.get_driver() is active else None


Current = Annotated[flow.Snapshot | None, Depends(snapshot)]


def meta(x, status="ok"):
    if not x:
        return dict(
            available=False,
            status="unavailable",
            limitations=[
                "No matching current enrichment. Check the configured dataset, source and artifact."
            ],
        )
    return dict(available=True, status=status, revision=x.report.revision)


def node(x, key):
    s = x.report.symbols[key]
    return m.Variable(
        id=key,
        name=s.name,
        program=s.program,
        programUid="Program:" + s.program,
        qualified=s.qualified,
        storage=s.storage,
        pic=s.pic,
        declaration=asdict(s.evidence),
        traceable=bool(x.graph.up.get(key) or x.graph.down.get(key)),
        **x.mapped[key],
    )


def finding(x, f):
    return m.Finding(
        source=f.source,
        target=f.target,
        site=asdict(f.site),
        sourceName=x.report.symbols[f.source].name,
        targetName=x.report.symbols[f.target].name,
        unit=f.unit,
        sourceCapacity=f.source_capacity,
        targetCapacity=f.target_capacity,
        confidence=f.confidence,
        reason=f.reason,
    )


@router.get("/summary")
async def summary(x: Current) -> m.Summary:
    if not x:
        return m.Summary(**meta(x))
    return m.Summary(
        **meta(x),
        counts={
            **x.summary,
            "symbols": len(x.mapped),
            "mapping": dict(Counter(v["mapping"] for v in x.mapped.values())),
        },
    )


@router.get("/symbols")
async def symbols(
    x: Current,
    q: Annotated[str, Query(max_length=128)] = "",
    program: Program = None,
    fieldUid: Symbol = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> m.Symbols:
    if not x:
        return m.Symbols(**meta(x))
    keys = x.mapped if fieldUid is None else x.by_field.get(fieldUid, [])
    matches = [
        k
        for k in keys
        if q.upper() in x.report.symbols[k].name
        and (not program or x.report.symbols[k].program == program.upper())
    ]
    return m.Symbols(
        **meta(x), total=len(matches), items=[node(x, k) for k in matches[offset : offset + limit]]
    )


def candidates(x, key):
    if key is None:
        return x.mapped
    return [key] if key in x.mapped else x.by_field.get(key, [])


@router.get("/findings")
async def findings(
    x: Current, program: Program = None, id: Symbol = None, limit: Limit = 25, offset: Offset = 0
) -> m.Findings:
    if not x:
        return m.Findings(**meta(x))
    keys = candidates(x, id)
    matches = [
        f
        for f in x.report.findings
        if (not program or f.site.program == program.upper())
        and (f.source in keys or f.target in keys)
    ]
    return m.Findings(
        **meta(x),
        total=len(matches),
        items=[finding(x, f) for f in matches[offset : offset + limit]],
    )


@router.get("/calls")
async def calls(
    x: Current,
    program: Program = None,
    unknownId: Symbol = None,
    limit: Limit = 25,
    offset: Offset = 0,
) -> m.Calls:
    if not x:
        return m.Calls(**meta(x))
    # Reconcile on every request so an expert decision takes precedence immediately.
    live = await driver.run_read(flow.CALLS)
    items = []
    for c in x.report.calls:
        if program and c.site.program != program.upper():
            continue
        link = flow.call_link(c, live, x.locations)
        if unknownId and link.get("unknownId") != unknownId:
            continue
        origins = {
            key: asdict(x.report.definitions[key].site)
            for v in c.reaching.candidates
            for key in v.origins
        }
        names = [
            m.Candidate(
                value=v.value, origins=v.origins, internal=v.value.rstrip().upper() in x.programs
            )
            for v in c.reaching.candidates
        ]
        items.append(
            m.Call(
                site=asdict(c.site),
                symbol=c.symbol,
                variable=c.variable,
                status=c.status,
                target=c.target,
                confidence=c.confidence,
                method=c.method,
                candidates=names,
                incomplete=c.incomplete,
                reasons=c.reasons,
                definitions=c.reaching.definitions,
                assignments=origins,
                **link,
            )
        )
    return m.Calls(**meta(x), total=len(items), items=items[offset : offset + limit])


def edge(f):
    return m.Edge(
        id=flow.edge_id(f),
        source=f.source,
        target=f.target,
        operation=f.site.operation,
        status=f.status,
        confidence=f.confidence,
        site=asdict(f.site),
        reasons=f.reasons,
        sourceDefinitions=f.source_definitions,
        targetDefinition=f.target_definition,
    )


@router.get("/trace")
async def trace(
    x: Current,
    id: Annotated[str, Query(min_length=1, max_length=1024)],
    direction: Literal["up", "down", "both"] = "both",
    depth: Annotated[int, Query(ge=1, le=5)] = 3,
    limit: Limit = 30,
) -> m.Trace:
    if not x:
        return m.Trace(**meta(x))
    keys = candidates(x, id)
    if not keys:
        return m.Trace(**meta(x, "unsupported"))
    if len(keys) > 1:
        return m.Trace(
            **meta(x, "ambiguous"),
            choices=[node(x, k) for k in keys[:limit]],
            truncated=len(keys) > limit,
            summary={"choices": len(keys)},
        )
    root = keys[0]
    directions = ("up", "down") if direction == "both" else (direction,)
    result = m.Trace(
        **meta(x),
        root=node(x, root),
        limitations=["Possible static dependencies only. Partial edges indicate uncertainty."],
    )
    edges = {}
    nodes = {root: result.root}
    for way in directions:
        t = x.graph.trace(root, way, depth, limit)
        result.truncated |= t.truncated
        for path in t.paths:
            ids = []
            for f in path.steps:
                key = flow.edge_id(f)
                edges[key] = edge(f)
                ids.append(key)
                for v in (f.source, f.target):
                    if v not in nodes:
                        nodes[v] = node(x, v)
            result.paths.append(m.Path(direction=way, status=path.status, edges=ids))
        result.definitions.update({k: m.Site(**asdict(d.site)) for k, d in t.definitions.items()})
        result.boundaries.extend(m.Site(**asdict(b)) for b in t.boundaries.values())
    result.boundaries = list({b.id: b for b in result.boundaries}.values())
    result.edges = list(edges.values())
    result.nodes = list(nodes.values())
    sites = {e.site.id for e in result.edges}
    result.findings = [
        finding(x, f)
        for f in x.report.findings
        if root in (f.source, f.target) or f.site.id in sites
    ][:limit]
    if not result.root.traceable:
        result.status = "unsupported"
    result.summary = {"edges": len(edges), "paths": len(result.paths), "nodes": len(nodes)}
    return result
