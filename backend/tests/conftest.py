"""Shared fixtures. API tests run against the seeded demo database (run `seed` first).

Tests never call the real LLM (free-tier quota, and results must be repeatable): every test runs
with the no-AI client unless it installs a fake one with `fake_llm`. The real Groq check lives in
test_llm_live.py and only runs with LLM_LIVE_TESTS=1.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.explain import service
from app.main import app
from app.nl import pipeline
from app.nl.llm import NullLLMClient, set_llm


class FakeLLM:
    """Replies with the given JSON objects in order (an Exception is raised instead)."""

    enabled = True
    provider = "groq"
    model = "fake-model"

    def __init__(self, *replies: dict[str, Any] | Exception):
        self.replies = list(replies)
        self.calls: list[tuple[str, str]] = []

    async def complete_json(self, system: str, user: str, max_tokens: int = 1500) -> dict:
        self.calls.append((system, user))
        reply = self.replies.pop(0) if self.replies else {"kind": "none", "reason": "no reply"}
        if isinstance(reply, Exception):
            raise reply
        return reply


def _clear() -> None:
    pipeline._ai_cards.clear()
    service._cache.clear()


@pytest.fixture(autouse=True)
def no_real_llm() -> Iterator[None]:
    set_llm(NullLLMClient())
    _clear()
    yield
    set_llm(NullLLMClient())


@pytest.fixture
def fake_llm() -> Iterator[Any]:
    def install(*replies: dict[str, Any] | Exception) -> FakeLLM:
        fake = FakeLLM(*replies)
        set_llm(fake)
        _clear()
        return fake
    yield install
    set_llm(NullLLMClient())
    _clear()


@pytest.fixture(scope="session")
def client() -> Iterator[TestClient]:
    with TestClient(app) as c:
        yield c
