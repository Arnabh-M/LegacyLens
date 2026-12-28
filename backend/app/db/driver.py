"""Neo4j async driver lifecycle and query helpers.

All app queries go through `run_read`, which:
  * executes inside a READ transaction (Neo4j refuses writes there), and
  * applies the configured timeout.
The one exception is expert verification (D-078), which uses `run_write`.
Parameters are always passed separately from the Cypher text (never concatenated).
"""

from __future__ import annotations

from typing import Any

from neo4j import AsyncDriver, AsyncGraphDatabase, unit_of_work

from app.config import Settings, get_settings
from app.db import cache

_driver: AsyncDriver | None = None
_database: str = "neo4j"
_target: tuple[str, str, str] | None = None  # (uri, user, database) of the live connection


async def connect(uri: str, user: str, password: str, database: str = "neo4j") -> AsyncDriver:
    """(Re)connect to a Neo4j instance and verify it is reachable."""
    global _driver, _database, _target
    new = AsyncGraphDatabase.driver(uri, auth=(user, password))  # always re-checks the password
    try:
        await new.verify_connectivity()
    except Exception:
        await new.close()
        raise
    if _driver is not None:
        await _driver.close()
    _driver, _database = new, database
    if _target != (uri, user, database):
        cache.clear_all()  # cached answers belong to the previous database
    # Same database again ("Use demo database" after startup): keep the warmed-up answers.
    _target = (uri, user, database)
    return new


async def connect_from_settings(settings: Settings | None = None) -> AsyncDriver:
    s = settings or get_settings()
    return await connect(s.neo4j_uri, s.neo4j_user, s.neo4j_password, s.neo4j_database)


class NotConnectedError(RuntimeError):
    """No Neo4j connection yet (the API maps this to HTTP 503)."""


def get_driver() -> AsyncDriver:
    if _driver is None:
        raise NotConnectedError("Not connected to Neo4j")
    return _driver


def get_database() -> str:
    return _database


def is_configured() -> bool:
    """Local analysis artifacts belong only to the configured database."""
    s = get_settings()
    return _driver is not None and _target == (s.neo4j_uri, s.neo4j_user, s.neo4j_database)


async def close() -> None:
    global _driver
    if _driver is not None:
        await _driver.close()
        _driver = None


async def run_read(cypher: str, params: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    """Run a read-only query with timeout; return records as dicts."""
    timeout = get_settings().query_timeout_s

    @unit_of_work(timeout=timeout)
    async def work(tx: Any) -> list[dict[str, Any]]:
        result = await tx.run(cypher, params or {})
        return [r.data() async for r in result]

    async with get_driver().session(database=_database) as session:
        return await session.execute_read(work)


async def run_read_records(cypher: str, params: dict[str, Any], max_records: int
                           ) -> tuple[list[str], list[list[Any]], bool]:
    """Like run_read, but keeps graph values (nodes, relationships, paths) as driver objects and
    stops after `max_records`. For validated LLM queries, whose result shape isn't known.
    Returns (column names, rows, more rows existed)."""
    timeout = get_settings().query_timeout_s

    @unit_of_work(timeout=timeout)
    async def work(tx: Any) -> tuple[list[str], list[list[Any]], bool]:
        result = await tx.run(cypher, params)
        keys = list(result.keys())
        rows: list[list[Any]] = []
        more = False
        async for r in result:
            if len(rows) >= max_records:
                more = True
                break
            rows.append(list(r.values()))
        await result.consume()
        return keys, rows, more

    async with get_driver().session(database=_database) as session:
        return await session.execute_read(work)


async def run_write(statements: list[tuple[str, dict[str, Any]]],
                    timeout: float | None = None) -> list[list[dict[str, Any]]]:
    """The only write path (D-078): run parameterised statements in ONE write transaction, with
    the read timeout unless told otherwise. All succeed or none do. Used only by expert
    verification (app/db/verify.py), never by Ask, templates or LLM queries (run_read)."""
    timeout = timeout or get_settings().query_timeout_s

    @unit_of_work(timeout=timeout)
    async def work(tx: Any) -> list[list[dict[str, Any]]]:
        out = []
        for cypher, params in statements:
            result = await tx.run(cypher, params)
            out.append([r.data() async for r in result])
        return out

    async with get_driver().session(database=_database) as session:
        return await session.execute_write(work)


async def explain(cypher: str, params: dict[str, Any]) -> dict[str, Any] | None:
    """EXPLAIN a query (plans it, never runs it) inside a read transaction; return the plan."""
    timeout = get_settings().query_timeout_s

    @unit_of_work(timeout=timeout)
    async def work(tx: Any) -> dict[str, Any] | None:
        result = await tx.run("EXPLAIN " + cypher, params)
        summary = await result.consume()
        return summary.plan

    async with get_driver().session(database=_database) as session:
        return await session.execute_read(work)
