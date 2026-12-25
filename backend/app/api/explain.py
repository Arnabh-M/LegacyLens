"""Explain endpoint (Phase 6): POST /explain -> a grounded explanation with evidence."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.ratelimit import limit_explain
from app.explain import service
from app.models.explain import ExplainRequest, Explanation

router = APIRouter()


@router.post("/explain", response_model=Explanation, dependencies=[Depends(limit_explain)])
async def explain(body: ExplainRequest) -> Explanation:
    """Explain one item (with its neighbours) or an answer's items. Every sentence cites the
    graph items it is based on; with no LLM key the rule-based explainer answers."""
    return await service.explain(body)
