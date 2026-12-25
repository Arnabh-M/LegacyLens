"""Hosted mode (D-081) and the /api/ask rate limit (D-082)."""

from __future__ import annotations

from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient

from app.api.ratelimit import SlidingWindow, explain_limiter, limiter
from app.config import get_settings


class Clock:
    def __init__(self) -> None:
        self.t = 1000.0

    def __call__(self) -> float:
        return self.t


# ---------------------------------------------------------------- the limiter, pure
def test_per_client_limit_and_retry_after() -> None:
    clock = Clock()
    w = SlidingWindow(window_s=60, clock=clock)
    assert all(w.check("a", 3, 0) is None for _ in range(3))
    clock.t += 10
    assert w.check("a", 3, 0) == pytest.approx(50)  # the oldest call frees up 50 s from now
    assert w.check("b", 3, 0) is None  # another client is not affected


def test_window_slides() -> None:
    clock = Clock()
    w = SlidingWindow(window_s=60, clock=clock)
    for _ in range(2):
        assert w.check("a", 2, 0) is None
    assert w.check("a", 2, 0) is not None
    clock.t += 60
    assert w.check("a", 2, 0) is None


def test_overall_limit_counts_everybody() -> None:
    w = SlidingWindow(window_s=60, clock=Clock())
    assert w.check("a", 0, 2) is None
    assert w.check("b", 0, 2) is None
    assert w.check("c", 0, 2) is not None


def test_refused_call_is_not_counted() -> None:
    clock = Clock()
    w = SlidingWindow(window_s=60, clock=clock)
    assert w.check("a", 1, 10) is None
    for _ in range(5):
        assert w.check("a", 1, 10) is not None  # refused: must not use up the shared budget
    assert all(w.check(f"other{i}", 1, 10) is None for i in range(9))


def test_zero_means_no_limit() -> None:
    w = SlidingWindow(window_s=60, clock=Clock())
    assert all(w.check("a", 0, 0) is None for _ in range(500))


def test_retry_after_is_at_least_one_second() -> None:
    clock = Clock()
    w = SlidingWindow(window_s=60, clock=clock)
    w.check("a", 1, 0)
    clock.t += 59.99
    assert w.check("a", 1, 0) == 1.0


def test_idle_clients_are_forgotten() -> None:
    clock = Clock()
    w = SlidingWindow(window_s=60, clock=clock)
    for i in range(10_001):
        w.check(f"c{i}", 5, 0)
    clock.t += 61
    w.check("late", 5, 0)
    assert len(w._hits) == 1


# ---------------------------------------------------------------- through the API
@pytest.fixture
def limited(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    s = get_settings()
    monkeypatch.setattr(s, "ask_rate_per_min", 2)
    monkeypatch.setattr(s, "ask_rate_global_per_min", 0)
    limiter.reset()
    explain_limiter.reset()
    yield
    limiter.reset()
    explain_limiter.reset()


def test_ask_returns_429_over_the_limit(client: TestClient, limited: None) -> None:
    q = {"question": "Which programs nobody calls?"}
    assert client.post("/api/ask", json=q).status_code == 200
    assert client.post("/api/ask", json=q).status_code == 200
    r = client.post("/api/ask", json=q)
    assert r.status_code == 429
    assert 1 <= int(r.headers["Retry-After"]) <= 60
    assert "Try again in" in r.json()["detail"]


def test_ask_run_is_not_limited(client: TestClient, limited: None) -> None:
    """Running a vetted template never calls the LLM, so only /ask is limited."""
    for _ in range(4):
        r = client.post("/api/ask/run", json={"intent": "high_risk", "params": {"top": 1}})
        assert r.status_code == 200, r.text


def test_explain_returns_429_over_the_limit(client: TestClient, limited: None) -> None:
    body = {"nodeIds": ["Program:ACCTUPD"], "wording": "business"}
    assert client.post("/api/explain", json=body).status_code == 200
    assert client.post("/api/explain", json=body).status_code == 200
    r = client.post("/api/explain", json=body)
    assert r.status_code == 429
    assert 1 <= int(r.headers["Retry-After"]) <= 60
    assert "Try again in" in r.json()["detail"]


def test_hosted_refuses_custom_connect(client: TestClient,
                                       monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "hosted", True)
    r = client.post("/api/connect", json={"uri": "bolt://elsewhere.example:7687", "user": "u",
                                          "password": "secret-pw"})
    assert r.status_code == 403
    assert "secret-pw" not in r.text
    assert client.get("/api/schema").json()["nodeCount"] > 3000  # still on its own database


def test_hosted_still_allows_the_demo_database(client: TestClient,
                                               monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "hosted", True)
    r = client.post("/api/connect", json={"demo": True})
    assert r.status_code == 200
    assert r.json()["connected"] is True
