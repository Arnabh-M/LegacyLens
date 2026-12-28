"""Phase 9: the demo script (BUILD_PLAN §16) walked through the API, the §14 timing logic, and
the warm-up flag `make demo` waits for."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.db import cache, queries
from scripts import walk as walk_module
from scripts.perf import TARGETS, Timing
from scripts.walk import CARDDEMO_STEPS, STEPS, detect_dataset, walk


def test_the_whole_demo_script_passes(client: TestClient) -> None:
    ds = detect_dataset(client)
    # ai=True runs the explanation too: tests use the no-AI client, so it is rule-based here.
    steps = walk(client, ai=True, dataset=ds)
    expected_steps = CARDDEMO_STEPS if ds == "carddemo" else STEPS
    assert [s.name for s in steps] == [name for name, _ in expected_steps]
    failed = [(s.name, s.detail) for s in steps if s.status != "PASS"]
    assert not failed
    by = {s.name: s.detail for s in steps}
    if ds == "carddemo":
        assert "contract OK" in by["2 Schema contract"]
    else:
        assert by["5 Blast radius"].startswith(
            "25 programs, 3 tables, 6 rules, 4 jobs, 2 unresolved"
        )
        assert "every one cites evidence" in by["7 Explain"]


def test_a_failing_step_is_reported_and_the_walk_goes_on(
        client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    if detect_dataset(client) != "synthetic":
        pytest.skip("synthetic walk failure check requires synthetic dataset")
    monkeypatch.setattr(walk_module, "QUESTION", "Which programs nobody calls?")
    steps = {s.name: s for s in walk(client, dataset="synthetic")}
    assert steps["4 Ask"].status == "FAIL" and "routed to" in steps["4 Ask"].detail
    assert steps["5 Blast radius"].status == "PASS"  # one failure doesn't hide the rest


def test_timing_judges_the_median_against_the_target() -> None:
    t = Timing("x", 200, [10, 20, 900])
    assert (t.median, t.worst, t.ok) == (20, 900, True)
    assert not Timing("y", 200, [250, 260, 10]).ok
    assert [round(target) for _, target, _ in TARGETS] == [1000, 500, 200, 1000, 1000, 3000]


def test_health_says_when_the_warm_up_is_done(client: TestClient) -> None:
    assert client.get("/api/health").json()["warm"] is True  # the TestClient ran the lifespan


def test_reconnecting_to_the_same_database_keeps_the_cache(
        client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls = 0
    real = queries.run_read

    async def counting(*a, **k):
        nonlocal calls
        calls += 1
        return await real(*a, **k)

    monkeypatch.setattr(queries, "run_read", counting)
    cache.clear_all()
    client.get("/api/overview")
    assert client.post("/api/connect", json={"demo": True}).status_code == 200
    before = calls
    client.get("/api/overview")
    assert calls == before  # the warmed-up answer survived "Use demo database"
