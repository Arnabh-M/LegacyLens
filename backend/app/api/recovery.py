"""Crash recovery guide endpoints (D-084). Read-only, so they work on hosted copies too."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query

from app.db.audit import record_event
from app.impact import recovery
from app.models.recovery import JOB_ID, PROGRAM_ID, STEP, JobRun, JobStep, RecoveryGuide

router = APIRouter()

JobQ = Annotated[str, Query(max_length=80, pattern=JOB_ID)]
ProgramQ = Annotated[str, Query(max_length=80, pattern=PROGRAM_ID)]
StepQ = Annotated[str | None, Query(max_length=40, pattern=STEP)]


@router.get("/recovery/jobs", response_model=list[JobRun])
async def recovery_jobs(program: ProgramQ) -> list[JobRun]:
    """The batch jobs that run this program, and at which step."""
    return await recovery.jobs_for_program(program)


@router.get("/recovery/steps", response_model=list[JobStep])
async def recovery_steps(job: JobQ) -> list[JobStep]:
    """A job's steps in run order."""
    try:
        return await recovery.job_steps(job)
    except recovery.RecoveryError as exc:
        raise HTTPException(exc.status, str(exc)) from exc


@router.get("/recovery", response_model=RecoveryGuide)
async def recovery_guide(job: JobQ, failed: ProgramQ, step: StepQ = None) -> RecoveryGuide:
    """A suggested recovery guide for `job` when the step running `failed` (optionally the named
    `step`, if the program runs more than once) has crashed."""
    try:
        res = await recovery.guide(job, failed, step)
        record_event(
            "recovery", f"{job} ({failed})",
            f"{len(res.steps)} steps, {len(res.dataAtRisk)} data tables at risk",
        )
        return res
    except recovery.RecoveryError as exc:
        raise HTTPException(exc.status, str(exc)) from exc
