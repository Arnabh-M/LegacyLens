"""Dry-run PR diff analysis endpoints (Item 5). Read-only on Neo4j and GitHub."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from app.impact import pr as pr_impact
from app.models.pr import AnalyzePrRequest, AnalyzePrResult, SamplePrResponse

router = APIRouter()


@router.get("/analyze-pr/sample", response_model=SamplePrResponse)
async def analyze_pr_sample() -> SamplePrResponse:
    """Return an offline cached sample diff matching the active dataset."""
    return await pr_impact.sample_pr()


@router.post("/analyze-pr", response_model=AnalyzePrResult, response_model_by_alias=True)
async def analyze_pr(body: AnalyzePrRequest) -> AnalyzePrResult:
    """Analyze a pasted diff or read-only GitHub PR URL without posting anything."""
    try:
        return await pr_impact.analyze_pr(body)
    except pr_impact.PrAnalysisError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
