from fastapi import APIRouter

from app.config import get_settings
from app.db import driver, queries

router = APIRouter()


class Warm:
    """Set by the startup warm-up (main.warm_up) once every query shape has been planned."""
    done = False


@router.get("/health")
async def health() -> dict:
    """Liveness + Neo4j reachability. Never raises: reports status instead."""
    neo4j_ok, error = False, None
    ds_key, ds_label = None, None
    try:
        rows = await driver.run_read("RETURN 1 AS ok")
        neo4j_ok = rows == [{"ok": 1}]
        if neo4j_ok:
            ds_key, ds_label = await queries.active_dataset()
    except Exception as exc:  # report, don't crash
        error = type(exc).__name__
    s = get_settings()
    llm = "enabled" if s.llm_enabled else "disabled (templates + rule-based only)"
    return {
        "status": "ok",
        "neo4j": "reachable" if neo4j_ok else "unreachable",
        "neo4jError": error,
        "llm": llm,
        "llmEnabled": s.llm_enabled,  # provider and model only; the key never leaves the server
        "llmProvider": s.llm_provider if s.llm_enabled else None,
        "llmModel": s.llm_model if s.llm_enabled else None,
        "warm": Warm.done,  # the first clicks are fast (`make demo` waits for this)
        "readOnly": s.hosted,  # D-078: a hosted copy refuses expert verification (the only write)
        "dataset": ds_key,
        "datasetLabel": ds_label,
    }
