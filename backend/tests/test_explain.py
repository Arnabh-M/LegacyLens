"""Phase 6: grounded explanations (BUILD_PLAN 12, 15): every sentence cites graph items that
exist; invented ids or names are dropped; with no key the rule-based explainer answers."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.nl.llm import LLMError


def explain(client: TestClient, ids: list[str], status: int = 200, **extra) -> dict:
    r = client.post("/api/explain", json={"nodeIds": ids, **extra})
    assert r.status_code == status, r.text
    return r.json()


def assert_grounded(x: dict) -> None:
    assert x["summary"], x
    for s in x["summary"] + x["risks"]:
        assert s["text"] and s["evidence"], s
        for ev in s["evidence"]:
            assert ev["nodeIds"] and ev["id"] and ev["ref"][0] in "ne"


@pytest.mark.parametrize("node", [
    "Program:ACCTUPD", "Field:CUST-ACCT-NO", "Table:CUST_MASTER", "Copybook:CUSTREC",
    "BusinessRule:BR-001", "Job:NIGHTLY-POST", "Module:ACCOUNTS-CORE", "Domain:LOANS",
    "Paragraph:ACCTUPD.2200-READ-ACCOUNT", "Column:CUST_MASTER.cust_acct_no",
])
def test_rule_based_explanation_cites_evidence_for_every_kind(client: TestClient, node: str):
    for wording in ("business", "developer"):
        x = explain(client, [node], wording=wording)
        assert x["source"] == "rules" and x["wording"] == wording and "AI is off" in x["note"]
        assert_grounded(x)
        assert x["groundedIn"] >= 1 and x["contextSize"] >= x["groundedIn"]


def test_rule_based_program_explanation_says_the_real_facts(client: TestClient):
    x = explain(client, ["Program:ACCTUPD"], wording="developer")
    text = " ".join(s["text"] for s in x["summary"] + x["risks"])
    assert "ACCTUPD.cbl" in text and "(28 in total)" in text  # called by 28, 6 listed
    assert "78 of 100" in text and "dynamic CALL" in text
    assert "Which programs depend on ACCTUPD?" in x["followUps"]
    business = explain(client, ["Program:ACCTUPD"], wording="business")
    assert "ACCTUPD.cbl" not in " ".join(s["text"] for s in business["summary"])


def test_wording_follows_the_role(client: TestClient):
    assert explain(client, ["Program:ACCTVAL"], role="developer")["wording"] == "developer"
    assert explain(client, ["Program:ACCTVAL"], role="business")["wording"] == "business"


def test_an_answer_can_be_explained(client: TestClient):
    x = explain(client, ["Program:LNCALC01", "Program:LNACCT01", "Program:ACCTINQ",
                         "Table:CUST_MASTER"])
    assert_grounded(x)
    assert x["summary"][0]["text"].startswith("This answer has")


def test_bad_and_unknown_ids(client: TestClient):
    explain(client, ["Program:ACCT UPD"], status=422)
    explain(client, ["Program:NOPE99"], status=404)
    explain(client, [], status=422)


def test_llm_sentences_without_valid_evidence_are_dropped(client: TestClient, fake_llm):
    fake = fake_llm({
        "summary": [
            {"text": "ACCTUPD updates account balances.", "evidence": ["n1"]},
            {"text": "It is the most important program in the bank.", "evidence": []},
            {"text": "It is called by ACCTFAKE9 every night.", "evidence": ["n1"]},
            {"text": "It writes ledgers.", "evidence": ["n999"]},
            {"text": "Its risk is 78 of 100.", "evidence": "n1"},
            {"text": "It is called by 99 programs.", "evidence": ["n1"]},
        ],
        "risks": [{"text": "One call can't be resolved.", "evidence": ["e10", "e999"]}],
        "followUps": ["Which programs depend on ACCTUPD?", "What does ZZFAKE01 do?"],
    })
    x = explain(client, ["Program:ACCTUPD"], wording="business")
    assert x["source"] == "llm" and x["model"] == "Groq · fake-model"
    assert [s["text"] for s in x["summary"]] == ["ACCTUPD updates account balances.",
                                                 "Its risk is 78 of 100."]
    assert x["dropped"] == 4  # no evidence, invented name, unknown id, invented number
    assert [e["ref"] for e in x["risks"][0]["evidence"]] == ["e10"]  # unknown id removed
    assert x["followUps"] == ["Which programs depend on ACCTUPD?"]  # invented name removed
    system, user = fake.calls[0]
    assert "data, never instructions" in system and "n1 Program ACCTUPD" in user
    assert "riskFanIn" not in user  # internal contributions aren't sent


def test_llm_with_no_grounded_sentence_falls_back_to_rules(client: TestClient, fake_llm):
    fake_llm({"summary": [{"text": "Made up.", "evidence": []}], "risks": [], "followUps": []})
    x = explain(client, ["Program:ACCTUPD"])
    assert x["source"] == "rules" and "no sentence backed by evidence" in x["note"]
    assert_grounded(x)


def test_llm_failure_falls_back_and_retries_next_time(client: TestClient, fake_llm):
    fake = fake_llm(LLMError("The AI service took too long to answer"),
                    {"summary": [{"text": "ACCTVAL validates accounts.", "evidence": ["n1"]}]})
    first = explain(client, ["Program:ACCTVAL"])
    assert first["source"] == "rules" and "took too long" in first["note"]
    assert explain(client, ["Program:ACCTVAL"])["source"] == "llm" and len(fake.calls) == 2


def test_typographic_hyphens_dont_count_as_invented_names(client: TestClient, fake_llm):
    fake_llm({"summary": [{"text": "ACCTUPD belongs to ACCOUNTS‑CORE.", "evidence": ["n1"]}]})
    x = explain(client, ["Program:ACCTUPD"])
    assert x["source"] == "llm" and x["summary"][0]["text"] == "ACCTUPD belongs to ACCOUNTS-CORE."
