"""Crash recovery guide (D-084). Given a job and the step that failed, say what ran, what data may
be half-written, who is waiting on it downstream, what couldn't be traced, and a *suggested*
restart checklist. Read-only (run_read), and every property is optional so a parsed dataset
(CardDemo) with no `step` or `schedule` still works: steps then keep their JCL line order."""

from __future__ import annotations

import re
from typing import Any

from app.db import driver
from app.models.recovery import (
    ChecklistItem,
    DataAtRisk,
    JobRun,
    JobStep,
    RecoveryGuide,
    RecoveryStep,
    Unconfirmed,
    WaitingReader,
)

WAITING_CAP = 60


class RecoveryError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


Q_JOBS_FOR_PROGRAM = """
MATCH (j:Job)-[r:RUNS]->(p:Program {uid: $program})
RETURN j.uid AS jobId, j.name AS job, r.step AS step, j.schedule AS schedule
ORDER BY j.name, r.step
"""

Q_JOB = """
MATCH (j:Job {uid: $job})
OPTIONAL MATCH (j)-[r:RUNS]->(p:Program)
RETURN j.name AS job, j.member AS member, j.schedule AS schedule,
       collect(CASE WHEN p IS NULL THEN NULL ELSE {programId: p.uid, program: p.name,
               step: r.step, evidence: r.evidence, confidence: r.confidence} END) AS steps
"""

# Tables written by each step's program, or by a program it calls (one hop, traced calls only).
Q_WRITES = """
UNWIND $ids AS pid
MATCH (p:Program {uid: pid})
OPTIONAL MATCH (p)-[c:CALLS]->(callee:Program)
WHERE coalesce(c.confidence, 'certain') <> 'unresolved'
WITH p, [p] + collect(DISTINCT callee) AS writers
UNWIND writers AS w
MATCH (w)-[x:WRITES]->(t:Table)
RETURN p.uid AS stepProgramId, p.name AS stepProgram, w.name AS writer, t.uid AS tableId,
       t.name AS table, x.evidence AS evidence, x.paragraph AS paragraph,
       x.confidence AS confidence,
       EXISTS { (t)-[:HAS_COLUMN]->(col:Column) WHERE col.sensitive = true } AS sensitive
ORDER BY t.name, w.name
"""

# One row per reader program; scheduled readers (run by another job) first.
Q_READERS = """
MATCH (q:Program)-[r:READS]->(t:Table)
WHERE t.uid IN $tables AND NOT q.uid IN $exclude
WITH q, collect(DISTINCT t.name) AS tables, collect(r.evidence) AS evidence,
     collect(coalesce(r.confidence, 'certain')) AS confs
OPTIONAL MATCH (j:Job)-[:RUNS]->(q)
WHERE j.uid <> $job
WITH q, tables, evidence, confs, collect(DISTINCT j.name) AS jobs
RETURN q.uid AS programId, q.name AS program, tables, evidence, jobs,
       CASE WHEN 'inferred' IN confs THEN 'inferred' ELSE 'certain' END AS confidence
ORDER BY size(jobs) = 0, q.name
LIMIT $limit
"""

# Untraced calls from the open steps, or from a program they call (the same reach as Q_WRITES).
Q_UNRESOLVED = """
UNWIND $ids AS pid
MATCH (p:Program {uid: pid})
OPTIONAL MATCH (p)-[c0:CALLS]->(callee:Program)
WHERE coalesce(c0.confidence, 'certain') <> 'unresolved'
WITH p, collect(DISTINCT callee) AS callees
UNWIND [p] + callees AS caller
MATCH (caller)-[c:CALLS]->(u:Unknown)
WHERE c.confidence = 'unresolved'
RETURN DISTINCT caller.name AS program, u.hint AS hint, c.evidence AS evidence,
       u.reason AS reason
ORDER BY program, evidence
"""


def _line(evidence: Any) -> int:
    m = re.search(r":(\d+)\s*$", str(evidence or ""))
    return int(m.group(1)) if m else 0


def order_steps(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Named steps in name order (STEP010 < STEP020); otherwise the JCL line in the evidence."""
    return sorted(rows, key=lambda r: (r.get("step") is None, str(r.get("step") or ""),
                                       _line(r.get("evidence")), str(r.get("program"))))


def mark_steps(rows: list[dict[str, Any]], failed: str, step: str | None) -> list[RecoveryStep]:
    """Statuses around the failed step. Raises if that step isn't in the job."""
    idx = next((i for i, r in enumerate(rows)
                if r["programId"] == failed and (step is None or r.get("step") == step)), None)
    if idx is None:
        raise RecoveryError(422, "That program doesn't run in this job at that step.")
    return [RecoveryStep(
        step=r.get("step"), programId=r["programId"], program=r["program"],
        evidence=r.get("evidence"), confidence=r.get("confidence") or "certain",
        status="done" if i < idx else "failed" if i == idx else "not_run",
    ) for i, r in enumerate(rows)]


def _names(items: list[str], limit: int = 5) -> str:
    uniq = list(dict.fromkeys(items))
    head = ", ".join(uniq[:limit])
    return head + (f" and {len(uniq) - limit} more" if len(uniq) > limit else "")


def build_checklist(steps: list[RecoveryStep], data: list[DataAtRisk],
                    waiting: list[WaitingReader], unconfirmed: list[Unconfirmed]
                    ) -> list[ChecklistItem]:
    """The suggested restart checklist. Pure: every line names the evidence it rests on."""
    failed = next(s for s in steps if s.status == "failed")
    label = f"{failed.step} ({failed.program})" if failed.step else failed.program
    half = [d for d in data if d.state == "half_written"]
    done = [d for d in data if d.state == "written"]
    later = [s for s in steps if s.status == "not_run"]
    out: list[ChecklistItem] = []
    if half:
        out.append(ChecklistItem(
            text=f"Before any rerun, check {_names([d.table for d in half])} for rows "
                 f"{failed.program} may have half-written, and roll them back if needed.",
            evidence=[d.evidence for d in half if d.evidence]))
    else:
        out.append(ChecklistItem(
            text=f"{failed.program} writes no tables we can trace, so a rerun is unlikely to "
                 "leave half-written data. Still check the step's own output files.",
            evidence=[failed.evidence] if failed.evidence else []))
    if done:
        out.append(ChecklistItem(
            text=f"Earlier steps already finished and wrote {_names([d.table for d in done])}. "
                 f"Restarting the whole job could apply those twice: restart from {label}.",
            evidence=[d.evidence for d in done if d.evidence]))
    else:
        out.append(ChecklistItem(text=f"Restart from {label}.",
                                 evidence=[failed.evidence] if failed.evidence else []))
    if later:
        out.append(ChecklistItem(
            text=f"Let the {len(later)} remaining step(s) run after it: "
                 f"{_names([s.step or s.program for s in later])}.",
            evidence=[s.evidence for s in later if s.evidence]))
    scheduled = [w for w in waiting if w.jobs]
    if scheduled:
        out.append(ChecklistItem(
            text=f"Hold {len(scheduled)} program(s) in other batch jobs that read this data "
                 f"until the rerun finishes: {_names([w.program for w in scheduled])} "
                 f"(jobs {_names([j for w in scheduled for j in w.jobs])}).",
            evidence=[e for w in scheduled for e in w.evidence[:1]][:10]))
    if len(waiting) > len(scheduled):
        rest = [w for w in waiting if not w.jobs]
        out.append(ChecklistItem(
            text=f"Re-test {len(rest)} other program(s) that read this data once it is "
                 f"consistent: {_names([w.program for w in rest])}.",
            evidence=[e for w in rest for e in w.evidence[:1]][:10]))
    if unconfirmed:
        out.append(ChecklistItem(
            text=f"{len(unconfirmed)} call(s) couldn't be traced: check by hand what they "
                 "write before restarting.",
            evidence=[u.evidence for u in unconfirmed if u.evidence]))
    return out


async def jobs_for_program(program: str) -> list[JobRun]:
    rows = await driver.run_read(Q_JOBS_FOR_PROGRAM, {"program": program})
    return [JobRun(**r) for r in rows]


async def job_steps(job: str) -> list[JobStep]:
    rows = await driver.run_read(Q_JOB, {"job": job})
    if not rows:
        raise RecoveryError(404, "No such job.")
    return [JobStep(**{k: r.get(k) for k in ("step", "programId", "program", "evidence")})
            for r in order_steps(rows[0]["steps"])]


async def guide(job: str, failed: str, step: str | None = None) -> RecoveryGuide:
    rows = await driver.run_read(Q_JOB, {"job": job})
    if not rows:
        raise RecoveryError(404, "No such job.")
    head = rows[0]
    if not head["steps"]:
        raise RecoveryError(404, "This job runs no programs we know of.")
    steps = mark_steps(order_steps(head["steps"]), failed, step)
    state = {"done": "written", "failed": "half_written", "not_run": "not_written"}
    status = {s.programId: s.status for s in steps}

    data: list[DataAtRisk] = []
    for r in await driver.run_read(Q_WRITES, {"ids": list(status)}):
        data.append(DataAtRisk(
            tableId=r["tableId"], table=r["table"], stepProgram=r["stepProgram"],
            writer=r["writer"], evidence=r.get("evidence"), paragraph=r.get("paragraph"),
            confidence=r.get("confidence") or "certain", sensitive=bool(r.get("sensitive")),
            state=state[status[r["stepProgramId"]]]))  # type: ignore[arg-type]

    pending = sorted({d.tableId for d in data if d.state != "written"})
    raw = await driver.run_read(Q_READERS, {"tables": pending, "exclude": list(status),
                                            "job": job, "limit": WAITING_CAP + 1})
    waiting = [WaitingReader(**{**r, "evidence": [e for e in r["evidence"] if e]})
               for r in raw[:WAITING_CAP]]

    open_ids = [s.programId for s in steps if s.status != "done"]
    unconfirmed = [Unconfirmed(**r)
                   for r in await driver.run_read(Q_UNRESOLVED, {"ids": open_ids})]

    sensitive = sorted({d.table for d in data if d.sensitive and d.state != "not_written"})
    failed_step = next(s for s in steps if s.status == "failed")
    return RecoveryGuide(
        jobId=job, job=head["job"], member=head.get("member"), schedule=head.get("schedule"),
        failedProgram=failed_step.program, failedStep=failed_step.step, steps=steps,
        dataAtRisk=data, waiting=waiting, unconfirmed=unconfirmed,
        checklist=build_checklist(steps, data, waiting, unconfirmed),
        signOff=(f"Sensitive data involved ({_names(sensitive)}): get a lead's sign-off before "
                 "any manual fix to these tables.") if sensitive else None,
        truncated=len(raw) > WAITING_CAP,
    )
