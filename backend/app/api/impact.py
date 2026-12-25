"""Impact endpoints (Phase 4): POST /impact, GET /impact/stream (SSE), POST /field-impact."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator
from typing import Annotated, Literal, TypeVar

from fastapi import APIRouter, Query, Request
from fastapi.responses import StreamingResponse
from neo4j.exceptions import ClientError, ServiceUnavailable

from app.db.audit import record_event
from app.db.cache import cached
from app.db.driver import NotConnectedError
from app.db.graphio import BadId, NotFound, check_rel_types, parse_id
from app.impact import field, traversal
from app.impact.collect import sse
from app.models.impact import (
    ChangeType,
    Direction,
    FieldImpactRequest,
    FieldImpactResult,
    ImpactHop,
    ImpactRequest,
    ImpactResult,
    UnresolvedEvent,
)
from app.nl.followups import IMPACT_INTENTS, for_result

router = APIRouter()
R = TypeVar("R", ImpactResult, FieldImpactResult)
log = logging.getLogger("legacylens.impact")


@cached(ttl=300)
async def _generic(node_id: str, direction: str, depth: int, rel_types: tuple[str, ...],
                   inferred: bool, limit: int) -> ImpactResult:
    return await with_follow_ups(
        await traversal.run(node_id, direction, depth, rel_types, inferred, limit))


@cached(ttl=300)
async def _field(uid: str, change: str, new_pic: str | None, inferred: bool,
                 depth: int) -> FieldImpactResult:
    return await with_follow_ups(await field.run(node_id=uid, change=change, new_pic=new_pic,
                                                 include_inferred=inferred, max_depth=depth))


async def with_follow_ups(res: R) -> R:
    """Next questions about the start, the riskiest program and the busiest table reached."""
    res.followUps = await for_result(res.start, res.nodes, res.edges, IMPACT_INTENTS)
    return res


@router.post("/impact", response_model=ImpactResult, response_model_by_alias=True)
async def impact(body: ImpactRequest) -> ImpactResult:
    parse_id(body.nodeId)
    types = tuple(check_rel_types(body.relTypes))
    res = await _generic(body.nodeId, body.direction, body.maxDepth, types,
                         body.includeInferred, body.limit)
    tier_lbl = f"Tier {res.actions.tier.level}" if res.actions and res.actions.tier else None
    record_event("impact", body.nodeId, res.summary.text, tier=tier_lbl)
    return res


@router.post("/field-impact", response_model=FieldImpactResult, response_model_by_alias=True)
async def field_impact(body: FieldImpactRequest) -> FieldImpactResult:
    uid = field.field_uid(body.fieldName, body.nodeId)
    res = await _field(uid, body.changeType, body.newPic, body.includeInferred, body.maxDepth)
    tier_lbl = f"Tier {res.actions.tier.level}" if res.actions and res.actions.tier else None
    record_event("field_impact", uid, res.summary.text, tier=tier_lbl)
    return res


ERRORS = {BadId: "That id isn't valid.", NotFound: "That item isn't in the graph.",
          NotConnectedError: "Not connected to Neo4j.",
          ServiceUnavailable: "Neo4j is unavailable."}


@router.get("/impact/stream")
async def impact_stream(
    request: Request,
    nodeId: Annotated[str, Query(max_length=140)],
    direction: Direction = "both",
    maxDepth: Annotated[int, Query(ge=1, le=5)] = 3,
    includeInferred: bool = True,
    limit: Annotated[int, Query(ge=10, le=300)] = 300,
    relTypes: Annotated[list[str] | None, Query()] = None,
    mode: Literal["auto", "generic", "field"] = "auto",
    changeType: ChangeType = "length",
    newPic: Annotated[str | None, Query(max_length=40, pattern=r"^[A-Za-z0-9() .,+\-]*$")] = None,
) -> StreamingResponse:
    """Server-sent events: `hop` per depth, then `unresolved`, `summary` (the full result
    without its nodes/edges, which the hops already sent), and `done`. Closing the stream
    cancels the running query."""
    label, _ = parse_id(nodeId)  # bad ids fail as a normal 422 before the stream opens
    types = tuple(check_rel_types([t for v in relTypes or [] for t in v.split(",")]))
    use_field = mode == "field" or (mode == "auto" and label == "Field")

    async def events() -> AsyncIterator[str]:
        source = (field.stream(node_id=nodeId, change=changeType, new_pic=newPic,
                               include_inferred=includeInferred, max_depth=maxDepth)
                  if use_field else
                  traversal.stream(nodeId, direction, maxDepth, types, includeInferred, limit))
        try:
            async for item in source:
                if await request.is_disconnected():
                    log.info("impact stream for %s cancelled by the client", nodeId)
                    return
                if isinstance(item, ImpactHop):
                    yield sse("hop", item)
                elif isinstance(item, UnresolvedEvent):
                    yield sse("unresolved", item)
                else:
                    item = await with_follow_ups(item)
                    yield sse("summary", item.model_copy(update={"nodes": [], "edges": []}))
            yield sse("done", {"ok": True})
        except asyncio.CancelledError:
            # The client closed the stream (Cancel, or a new run): the running query is
            # cancelled with this task, and its read transaction is rolled back.
            log.info("impact stream for %s cancelled by the client", nodeId)
            raise
        except tuple(ERRORS) as exc:  # type: ignore[misc]
            yield sse("error", {"detail": ERRORS[type(exc)]})
        except ClientError as exc:
            timed_out = "TimedOut" in (exc.code or "")
            yield sse("error", {"detail": "The query took too long and was cancelled. Try fewer "
                                          "hops." if timed_out else "The database rejected the "
                                          "query."})

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})
