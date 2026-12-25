"""Ask endpoints (Phase 5): POST /ask (interpretation card), POST /ask/run (execute)."""

from __future__ import annotations

import time

from fastapi import APIRouter, Depends

from app.api.ratelimit import limit_ask
from app.db.audit import record_event
from app.models.ask import AskAnswer, AskRequest, AskResponse, AskRunRequest
from app.nl import pipeline

router = APIRouter()


@router.post("/ask", response_model=AskResponse, dependencies=[Depends(limit_ask)])
async def ask(body: AskRequest) -> AskResponse:
    """Understand the question and say what would run. Nothing is executed here."""
    return await pipeline.ask(body)


@router.post("/ask/run", response_model=AskAnswer, response_model_by_alias=True)
async def ask_run(body: AskRunRequest) -> AskAnswer:
    """Run a stored interpretation (`queryToken`) or a template with edited params. The Cypher
    is always rebuilt on the server from the vetted template."""
    start = time.perf_counter()
    answer = await pipeline.run(body)
    answer.params = {**answer.params, "_ms": round((time.perf_counter() - start) * 1000)}
    record_event("ask", answer.intent, answer.answerSummary or answer.title)
    return answer
