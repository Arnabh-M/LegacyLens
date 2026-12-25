"""Crash recovery guide (D-084): read-only, against the seeded demo database (NIGHTLY-POST runs
PAYPOST at STEP010 and ACCTRECN at STEP020)."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.impact import recovery
from app.models.recovery import DataAtRisk, RecoveryStep

JOB = "Job:NIGHTLY-POST"


def guide(client: TestClient, failed: str, **params: str) -> dict[str, Any]:
    r = client.get("/api/recovery", params={"job": JOB, "failed": failed, **params})
    assert r.status_code == 200, r.text
    return r.json()


def test_guide_when_the_second_step_fails(client: TestClient) -> None:
    g = guide(client, "Program:ACCTRECN")
    assert g["job"] == "NIGHTLY-POST" and g["failedStep"] == "STEP020"
    assert [(s["step"], s["status"]) for s in g["steps"]] == [
        ("STEP010", "done"), ("STEP020", "failed")]

    half = {d["table"] for d in g["dataAtRisk"] if d["state"] == "half_written"}
    written = {d["table"] for d in g["dataAtRisk"] if d["state"] == "written"}
    assert {"ACCT_BAL", "ACCT_MASTER", "TXN_HIST"} <= half  # via ACCTUPD / ACCTVAL it calls
    assert {"ACCT_BAL", "TXN_HIST", "STD_ORDER"} <= written  # PAYPOST already ran
    assert all(d["evidence"] for d in g["dataAtRisk"])
    assert g["signOff"] and "ACCT_BAL" in g["signOff"]

    readers = [w["program"] for w in g["waiting"]]
    assert len(readers) == len(set(readers)) and readers  # one row per program
    assert "PAYPOST" not in readers and "ACCTRECN" not in readers
    scheduled = [w for w in g["waiting"] if w["jobs"]]
    assert scheduled and g["waiting"][: len(scheduled)] == scheduled  # scheduled first
    assert all("NIGHTLY-POST" not in w["jobs"] for w in g["waiting"])

    # ACCTRECN calls ACCTUPD, whose two dynamic CALLs are the demo's unresolved ones.
    assert {u["program"] for u in g["unconfirmed"]} == {"ACCTUPD"}
    text = " ".join(i["text"] for i in g["checklist"])
    assert "restart from STEP020 (ACCTRECN)" in text and "couldn't be traced" in text
    assert all(i["evidence"] for i in g["checklist"])


def test_guide_when_the_first_step_fails(client: TestClient) -> None:
    g = guide(client, "Program:PAYPOST", step="STEP010")
    assert [s["status"] for s in g["steps"]] == ["failed", "not_run"]
    states = {d["state"] for d in g["dataAtRisk"]}
    assert "written" not in states and {"half_written", "not_written"} <= states
    first = g["checklist"][1]["text"]
    assert first == "Restart from STEP010 (PAYPOST)."
    assert any("remaining step(s)" in i["text"] and "STEP020" in i["text"]
               for i in g["checklist"])


def test_jobs_for_a_program(client: TestClient) -> None:
    r = client.get("/api/recovery/jobs", params={"program": "Program:PAYPOST"})
    assert r.status_code == 200
    assert {"jobId": JOB, "job": "NIGHTLY-POST", "step": "STEP010",
            "schedule": "Nightly 23:30"} in r.json()


def test_job_steps_in_run_order(client: TestClient) -> None:
    r = client.get("/api/recovery/steps", params={"job": JOB})
    assert r.status_code == 200
    assert [(s["step"], s["program"]) for s in r.json()] == [
        ("STEP010", "PAYPOST"), ("STEP020", "ACCTRECN")]
    assert client.get("/api/recovery/steps", params={"job": "Job:NOPE"}).status_code == 404


@pytest.mark.parametrize(("params", "status"), [
    ({"job": "Job:NO-SUCH-JOB", "failed": "Program:PAYPOST"}, 404),
    ({"job": JOB, "failed": "Program:ACCTUPD"}, 422),                 # not a step of this job
    ({"job": JOB, "failed": "Program:PAYPOST", "step": "STEP020"}, 422),
    ({"job": "NIGHTLY-POST", "failed": "Program:PAYPOST"}, 422),      # not a Job id
    ({"job": JOB, "failed": "Program:X' OR 1=1"}, 422),
])
def test_bad_requests(client: TestClient, params: dict[str, str], status: int) -> None:
    assert client.get("/api/recovery", params=params).status_code == status


def test_steps_without_names_keep_jcl_order() -> None:
    rows = [{"programId": "Program:B", "program": "B", "step": None, "evidence": "J.jcl:40"},
            {"programId": "Program:A", "program": "A", "step": None, "evidence": "J.jcl:12"}]
    steps = recovery.mark_steps(recovery.order_steps(rows), "Program:B", None)
    assert [(s.program, s.status) for s in steps] == [("A", "done"), ("B", "failed")]
    with pytest.raises(recovery.RecoveryError):
        recovery.mark_steps(rows, "Program:C", None)


def test_checklist_when_nothing_is_written() -> None:
    steps = [RecoveryStep(programId="Program:A", program="A", status="failed")]
    items = recovery.build_checklist(steps, [], [], [])
    assert "writes no tables we can trace" in items[0].text
    assert items[1].text == "Restart from A."
    one = DataAtRisk(tableId="Table:T", table="T", stepProgram="A", writer="A",
                     evidence="A.cbl:1", state="half_written")
    assert "check T" in recovery.build_checklist(steps, [one], [], [])[0].text
