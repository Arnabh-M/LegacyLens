"""Core read endpoints (Phase 2): connect, schema, search, overview, expand, neighbors, node."""

from __future__ import annotations

from typing import Annotated, Literal
from urllib.parse import urlparse

from fastapi import APIRouter, HTTPException, Query

from app.config import get_settings
from app.db import driver, queries
from app.db.graphio import LABELS, check_rel_types
from app.models.graph import (
    ConnectRequest,
    ConnectResponse,
    EdgesRequest,
    GraphPayload,
    NodeDetail,
    SchemaSummary,
    SearchHit,
)

router = APIRouter()
ALLOWED_SCHEMES = {"bolt", "neo4j", "bolt+s", "bolt+ssc", "neo4j+s", "neo4j+ssc"}


def _split(values: list[str] | None) -> list[str]:
    """Accept both ?types=A&types=B and ?types=A,B."""
    return [p.strip() for v in values or [] for p in v.split(",") if p.strip()]


@router.post("/connect", response_model=ConnectResponse, response_model_by_alias=True)
async def connect(body: ConnectRequest) -> ConnectResponse:
    """Connect to Neo4j for this server session. The password is never echoed back."""
    if body.demo:
        await driver.connect_from_settings()
        database = driver.get_database()
    else:
        if get_settings().hosted:  # D-081: one shared server must not be repointed by a visitor
            raise HTTPException(403, "This hosted copy only connects to its own database. "
                                     "Run LegacyLens locally to connect to yours.")
        if not (body.uri and body.user and body.password):
            raise HTTPException(422, "uri, user and password are required (or send demo: true)")
        if urlparse(body.uri).scheme not in ALLOWED_SCHEMES:
            raise HTTPException(422, "uri must start with bolt://, neo4j:// (or the +s variants)")
        database = body.database or "neo4j"
        try:
            await driver.connect(body.uri, body.user, body.password, database)
        except Exception as exc:  # auth / network errors: say so, but never echo credentials
            raise HTTPException(401, f"Could not connect: {type(exc).__name__}") from exc
    return ConnectResponse(connected=True, database=database, schema=await queries.schema())


@router.get("/schema", response_model=SchemaSummary)
async def get_schema() -> SchemaSummary:
    return await queries.schema()


@router.get("/search", response_model=list[SearchHit])
async def search(
    q: Annotated[str, Query(min_length=1, max_length=100)],
    types: Annotated[list[str] | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 10,
) -> list[SearchHit]:
    wanted = _split(types)
    bad = [t for t in wanted if t not in LABELS]
    if bad:
        raise HTTPException(422, f"Unknown node type(s): {', '.join(bad)}")
    return await queries.search(q, tuple(wanted), queries.clamp_limit(limit))


@router.get("/overview", response_model=GraphPayload)
async def overview(
    level: Literal["domain", "module"] = "domain",
    domain: Annotated[str | None, Query(max_length=60)] = None,
) -> GraphPayload:
    return await queries.overview(level, domain if level == "module" else None)


@router.get("/expand/{node_id}", response_model=GraphPayload)
async def expand(
    node_id: str,
    childType: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> GraphPayload:
    if childType is not None and childType not in LABELS:
        raise HTTPException(422, f"Unknown childType: {childType}")
    return await queries.expand(node_id, childType, queries.clamp_limit(limit), offset)


@router.get("/neighbors/{node_id}", response_model=GraphPayload)
async def neighbors(
    node_id: str,
    relTypes: Annotated[list[str] | None, Query()] = None,
    direction: Literal["in", "out", "both"] = "both",
    limit: Annotated[int, Query(ge=1)] = 50,
) -> GraphPayload:
    types = check_rel_types(_split(relTypes))
    return await queries.neighbors(node_id, tuple(types), direction, queries.clamp_limit(limit))


@router.post("/edges", response_model=GraphPayload)
async def edges(body: EdgesRequest) -> GraphPayload:
    """Lines to draw between the nodes on screen (structural nesting is not a line)."""
    ids = tuple(sorted(set(body.ids)))
    return await queries.edges_between(ids, body.includeUnknown, 1000)


@router.get("/node/{node_id}", response_model=NodeDetail)
async def node(node_id: str) -> NodeDetail:
    return await queries.node_detail(node_id)
