"""Phase 8 guided next questions (D-065): every follow-up chip runs a vetted template at once."""

from __future__ import annotations

import json

import pytest
from fastapi.testclient import TestClient

from app.models.graph import GraphNode
from app.nl.followups import subject

QUESTIONS = [  # the Phase 5 acceptance questions that draw an answer map
    "Which programs depend on ACCTUPD?",
    "Which business rules relate to CUST_MASTER?",
    "How does LNCALC01 reach CUST_MASTER?",
    "Which programs nobody calls?",
    "Show the riskiest programs in Loans.",
]


def ask(client: TestClient, q: str) -> dict:
    r = client.post("/api/ask", json={"question": q})
    assert r.status_code == 200, r.text
    return r.json()


def answer(client: TestClient, q: str) -> tuple[dict, dict]:
    card = ask(client, q)
    r = client.post("/api/ask/run", json={"queryToken": card["queryToken"]})
    assert r.status_code == 200, r.text
    return card, r.json()


def check_runs_at_once(client: TestClient, follow_ups: list[str], not_again: tuple[str, str]):
    """Each chip routes to a vetted template, with no picker, and isn't the question just
    answered (same intent about the same thing)."""
    assert 2 <= len(follow_ups) <= 3, follow_ups
    assert len(set(follow_ups)) == len(follow_ups)
    for q in follow_ups:
        card = ask(client, q)
        assert card["source"] == "template" and card["autoRun"], (q, card["message"])
        assert not card["ambiguities"]
        subject_ids = {e["id"] for e in card["matchedEntities"]}
        assert not (card["intent"] == not_again[0] and not_again[1] in subject_ids), q


@pytest.mark.parametrize("question", QUESTIONS)
def test_answer_follow_ups_run_vetted_questions(client: TestClient, question: str):
    card, a = answer(client, question)
    subject_id = a["anchor"]["id"] if a.get("anchor") else ""
    check_runs_at_once(client, a["followUps"], (card["intent"], subject_id))


def test_answer_follow_ups_are_about_the_result(client: TestClient):
    _, a = answer(client, "Which programs depend on ACCTUPD?")
    assert a["followUps"][:2] == ["What does ACCTUPD depend on?",
                                  "What is affected if ACCTUPD changes?"]
    assert "Which programs depend on ACCTUPD?" not in a["followUps"]


def test_field_impact_follow_ups_skip_impact_questions(client: TestClient):
    r = client.post("/api/field-impact", json={"fieldName": "CUST-ACCT-NO"}).json()
    assert r["followUps"][:2] == ["Where is CUST-ACCT-NO used?",
                                  "Which business rules relate to CUST-ACCT-NO?"]
    check_runs_at_once(client, r["followUps"], ("field_impact", "Field:CUST-ACCT-NO"))
    assert not any(q.startswith("What is affected if CUST-ACCT-NO") for q in r["followUps"])


def test_impact_stream_summary_carries_follow_ups(client: TestClient):
    with client.stream("GET", "/api/impact/stream",
                       params={"nodeId": "Program:ACCTUPD", "maxDepth": 1}) as r:
        text = "".join(r.iter_text())
    block = next(b for b in text.split("\n\n") if b.startswith("event: summary"))
    summary = json.loads(block.split("data: ", 1)[1])
    assert summary["followUps"] and summary["nodes"] == []
    assert all("ACCTUPD changes" not in q for q in summary["followUps"][:2])


def test_no_follow_ups_about_the_system_or_unknown_targets():
    assert subject(None) is None
    assert subject(GraphNode(id="System:LEGACY-BANK", label="System", name="LEGACY-BANK")) is None
    assert subject(GraphNode(id="Unknown:X", label="Unknown", name="?")) is None
    para = GraphNode(id="Paragraph:ACCTUPD.2200-READ-ACCOUNT", label="Paragraph",
                     name="2200-READ-ACCOUNT", props={"program": "ACCTUPD"})
    assert subject(para).name == "2200-READ-ACCOUNT in ACCTUPD"  # type: ignore[union-attr]
