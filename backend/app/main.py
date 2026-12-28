"""FastAPI entry point."""

import asyncio
import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from neo4j.exceptions import ClientError, ServiceUnavailable

from app.api import (
    ask,
    audit,
    core,
    data_flow,
    explain,
    health,
    impact,
    lenses,
    pr,
    recovery,
    verify,
)
from app.config import get_settings
from app.db import cards, driver, matrix, queries
from app.db.driver import NotConnectedError
from app.db.graphio import BadId, NotFound
from app.impact import field, traversal
from app.models.ask import AskRequest, AskRunRequest
from app.nl import pipeline
from app.nl.linker import name_index
from app.nl.schema_info import schema_info
from app.templates import TEMPLATES
from app.templates.base import BadParams

log = logging.getLogger("legacylens")
logging.basicConfig(level=logging.INFO)


async def warm_up() -> None:
    """Neo4j plans each query shape on first use (~0.5 s). Do that before the first user does:
    the search name list, a fulltext search, one impact hop, a field impact, the templates and
    the lenses."""
    try:
        await queries.search("acct", (), 8)
        await queries.search("ac", (), 8)
        # Every role's home starts with the overview, and the architect's opens each area.
        overview = await queries.overview("domain", None)
        if overview.nodes:
            await queries.expand(overview.nodes[0].id, None, 80, 0)
        await traversal.run("Program:ACCTUPD", "both", 1, (), True, 50)
        # Field impact (the demo's centrepiece) has its own query shapes: plan them on the most
        # used data item. Without this the first trace took 3.2 s instead of ~0.3 s.
        busiest = await driver.run_read(
            "MATCH (f:Field)<-[r]-() WITH f, count(r) AS c ORDER BY c DESC LIMIT 1 "
            "RETURN f.uid AS uid", {})
        if busiest:
            await field.run(node_id=busiest[0]["uid"])
        await name_index()  # the Ask linker's name list
        await schema_info()  # the schema the LLM prompt and the validator use
        for t in TEMPLATES.values():  # plan every template's query shape once
            card = await pipeline.ask(AskRequest(question=t.examples[0]))
            if card.queryToken and t.run_as == "answer":
                await pipeline.run(AskRunRequest(queryToken=card.queryToken))
        # The lenses: one card query per label (one id of each) and the module matrix.
        await cards.cards(tuple(r["uid"] for r in await driver.run_read(
            "MATCH (n) WITH labels(n)[0] AS l, min(n.uid) AS uid RETURN uid", {})))
        await matrix.module_matrix()
        await touch()  # includes the business home's area cards
        log.info("Warm-up done")
    except Exception as exc:  # never block or crash startup (e.g. an empty database)
        log.info("Warm-up skipped: %s %s", type(exc).__name__, getattr(exc, "code", "") or "")
    health.Warm.done = True  # done or skipped: either way, nothing more is coming


async def touch() -> None:
    """Read every node and link once (a few ms on the demo graph), and refresh the cached
    answers the role homes open with. On a memory-tight Docker VM an idle Neo4j goes cold and
    the first clicks took 1-2 s; touching it keeps them at tens of ms (D-075)."""
    await driver.run_read("MATCH (n) RETURN count(n.name) AS n", {})
    await driver.run_read("MATCH ()-[r]->() RETURN count(r.confidence) AS r", {})
    overview = await queries.overview("domain", None)  # cached: re-queried only once expired
    await cards.cards(tuple(n.id for n in overview.nodes))


async def keep_warm(every_s: float) -> None:
    while True:
        await asyncio.sleep(every_s)
        try:
            await touch()
        except Exception as exc:  # never let the loop die (Neo4j restarting, not connected)
            log.info("Keep-warm skipped: %s", type(exc).__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    try:
        await driver.connect_from_settings()
        log.info("Connected to Neo4j")
        warm = asyncio.create_task(warm_up())  # noqa: RUF006 (kept alive below)
    except Exception as exc:  # app still starts; /api/connect can fix it later
        log.warning("Neo4j not reachable at startup: %s", exc)
        warm = None
        health.Warm.done = True  # no warm-up will run
    every = get_settings().keep_warm_s
    keeper = asyncio.create_task(keep_warm(every)) if every > 0 else None  # noqa: RUF006
    yield
    for task in (warm, keeper):
        if task and not task.done():
            task.cancel()
    await driver.close()


app = FastAPI(title="LegacyLens API", version="0.1.0", lifespan=lifespan)


@app.middleware("http")
async def timing(request: Request, call_next):
    """Log and expose request time (shown as 'query N ms' in dev mode)."""
    start = time.perf_counter()
    response = await call_next(request)
    ms = (time.perf_counter() - start) * 1000
    response.headers["X-Query-Time-Ms"] = f"{ms:.0f}"
    log.info("%s %s %.0f ms", request.method, request.url.path, ms)
    return response


@app.exception_handler(BadId)
async def bad_id(_: Request, exc: BadId) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.exception_handler(BadParams)
async def bad_params(_: Request, exc: BadParams) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.exception_handler(NotFound)
async def not_found(_: Request, exc: NotFound) -> JSONResponse:
    return JSONResponse({"detail": str(exc)}, status_code=404)


@app.exception_handler(NotConnectedError)
async def not_connected(_: Request, __: NotConnectedError) -> JSONResponse:
    return JSONResponse({"detail": "Not connected to Neo4j. POST /api/connect first."},
                        status_code=503)


@app.exception_handler(ServiceUnavailable)
async def db_unavailable(_: Request, __: ServiceUnavailable) -> JSONResponse:
    return JSONResponse({"detail": "Neo4j is unavailable."}, status_code=503)


@app.exception_handler(ClientError)
async def db_client_error(_: Request, exc: ClientError) -> JSONResponse:
    if "TimedOut" in (exc.code or ""):  # the per-query timeout from run_read
        return JSONResponse({"detail": "The query took too long and was cancelled. "
                                       "Try a smaller scope."}, status_code=504)
    log.error("Neo4j client error: %s", exc.code)
    return JSONResponse({"detail": "The database rejected the query."}, status_code=500)


app.include_router(health.router, prefix="/api")
app.include_router(core.router, prefix="/api")
app.include_router(impact.router, prefix="/api")
app.include_router(ask.router, prefix="/api")
app.include_router(explain.router, prefix="/api")
app.include_router(lenses.router, prefix="/api")
app.include_router(verify.router, prefix="/api")
app.include_router(recovery.router, prefix="/api")
app.include_router(pr.router, prefix="/api")
app.include_router(audit.router, prefix="/api")
app.include_router(data_flow.router, prefix="/api")
