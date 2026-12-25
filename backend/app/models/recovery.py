"""Crash recovery guide (D-084): what a failed batch step may have left behind, and a suggested
restart checklist. Read-only: built from RUNS, WRITES, READS and CALLS already in the graph."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

JOB_ID = r"^Job:[A-Za-z0-9@#$_.-]+$"
PROGRAM_ID = r"^Program:[A-Za-z0-9@#$_.-]+$"
STEP = r"^[A-Za-z0-9@#$_.-]+$"

StepStatus = Literal["done", "failed", "not_run"]
DataState = Literal["half_written", "written", "not_written"]


class JobRun(BaseModel):
    """One job that runs a program, and at which step (for the program entry point)."""
    jobId: str
    job: str
    step: str | None = None
    schedule: str | None = None


class JobStep(BaseModel):
    """One step of a job, in run order (for picking which step failed)."""
    step: str | None = None
    programId: str
    program: str
    evidence: str | None = None


class RecoveryStep(BaseModel):
    step: str | None = None
    programId: str
    program: str
    evidence: str | None = None
    confidence: str = "certain"
    status: StepStatus


class DataAtRisk(BaseModel):
    """A table a step writes: half-written (failed step), written (done) or not written."""
    tableId: str
    table: str
    stepProgram: str          # the job step's program
    writer: str               # the program that writes (the step itself, or a program it calls)
    evidence: str | None = None
    paragraph: str | None = None
    confidence: str = "certain"
    sensitive: bool = False
    state: DataState


class WaitingReader(BaseModel):
    """A program outside this job that reads tables the failed or skipped steps should write.
    `jobs` are the other batch jobs that run it (empty = online or not scheduled)."""
    programId: str
    program: str
    tables: list[str]
    evidence: list[str] = Field(default_factory=list)
    confidence: str = "certain"   # the weakest of its READS links
    jobs: list[str] = Field(default_factory=list)


class Unconfirmed(BaseModel):
    """A call from the failed or skipped steps that couldn't be traced."""
    program: str
    hint: str | None = None
    evidence: str | None = None
    reason: str | None = None


class ChecklistItem(BaseModel):
    text: str
    evidence: list[str] = Field(default_factory=list)


class RecoveryGuide(BaseModel):
    jobId: str
    job: str
    member: str | None = None
    schedule: str | None = None
    failedProgram: str
    failedStep: str | None = None
    steps: list[RecoveryStep]
    dataAtRisk: list[DataAtRisk]
    waiting: list[WaitingReader]
    unconfirmed: list[Unconfirmed]
    checklist: list[ChecklistItem]
    signOff: str | None = None   # set when sensitive data is involved
    truncated: bool = False      # the waiting list was cut at its cap
