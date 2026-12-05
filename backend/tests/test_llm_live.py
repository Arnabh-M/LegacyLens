"""Live check against the configured LLM (Groq). Skipped unless LLM_LIVE_TESTS=1, so normal test
runs never spend free-tier quota or depend on the network.

    docker compose exec -e LLM_LIVE_TESTS=1 backend python -m pytest -q tests/test_llm_live.py
"""

from __future__ import annotations

import os

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.nl.llm import set_llm

pytestmark = pytest.mark.skipif(
    os.environ.get("LLM_LIVE_TESTS") != "1" or not get_settings().llm_enabled,
    reason="live LLM tests: set LLM_LIVE_TESTS=1 (and an LLM key in backend/.env)")


@pytest.fixture
def real_llm():
    set_llm(None)  # the configured client
    yield
    from app.nl.llm import NullLLMClient
    set_llm(NullLLMClient())


def test_off_template_question_live(client: TestClient, real_llm) -> None:
    card = client.post("/api/ask", json={
        "question": "Which online programs read more than 3 tables?"}).json()
    assert card["source"] == "llm" and card["autoRun"] is False, card
    assert "Neo4j EXPLAIN passed" in card["checks"]
    answer = client.post("/api/ask/run", json={"queryToken": card["queryToken"]}).json()
    assert "ACCTINQ" in [r["name"] for r in answer["rows"]]


def test_explanation_live(client: TestClient, real_llm) -> None:
    x = client.post("/api/explain", json={"nodeIds": ["Program:ACCTUPD"]}).json()
    assert x["source"] == "llm" and x["summary"]
    assert all(s["evidence"] for s in x["summary"] + x["risks"])
