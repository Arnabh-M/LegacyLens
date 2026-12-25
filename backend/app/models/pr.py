"""Pydantic models for Analyze PR (Item 5, dry-run diff impact)."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.models.impact import ActionPlan, ApprovalTier, ChangeType, FieldCounts


class AnalyzePrRequest(BaseModel):
    diff: str | None = Field(default=None, max_length=500_000)
    prUrl: str | None = Field(default=None, max_length=400)
    includeInferred: bool = True


class ParsedFieldChange(BaseModel):
    file: str
    fieldName: str
    changeType: ChangeType
    oldPic: str | None = None
    newPic: str | None = None
    matched: bool = False
    fieldUid: str | None = None


class PrFieldImpact(BaseModel):
    fieldUid: str
    fieldName: str
    changeType: ChangeType
    oldPic: str | None = None
    newPic: str | None = None
    counts: FieldCounts
    actions: ActionPlan | None = None
    summaryText: str


class SamplePrResponse(BaseModel):
    dataset: Literal["carddemo", "synthetic"]
    title: str
    diff: str


class AnalyzePrResult(BaseModel):
    dryRun: bool = True
    source: Literal["diff", "github_url"]
    prUrl: str | None = None
    filesChanged: list[str] = Field(default_factory=list)
    parsedChanges: list[ParsedFieldChange] = Field(default_factory=list)
    impacts: list[PrFieldImpact] = Field(default_factory=list)
    tier: ApprovalTier | None = None
    markdownComment: str
    notes: list[str] = Field(default_factory=list)
