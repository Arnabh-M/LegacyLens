"""Phase 5: NL querying with templates (linker, router, templates, /ask, /ask/run).

Runs against the seeded demo database. The six acceptance questions are BUILD_PLAN §15."""

from __future__ import annotations

import re
from collections import Counter

import pytest
from fastapi.testclient import TestClient

from app.templates import TEMPLATES
from app.templates.base import validate


def ask(client: TestClient, question: str, **extra) -> dict:
    r = client.post("/api/ask", json={"question": question, **extra})
    assert r.status_code == 200, r.text
    return r.json()


def run(client: TestClient, body: dict, status: int = 200) -> dict:
    r = client.post("/api/ask/run", json=body)
    assert r.status_code == status, r.text
    return r.json()


def answer(client: TestClient, question: str) -> tuple[dict, dict]:
    card = ask(client, question)
    assert card["queryToken"], card
    return card, run(client, {"queryToken": card["queryToken"]})


def labels(a: dict) -> Counter:
    return Counter(r["label"] for r in a["rows"])


# ------------------------------------------------------------------ the six acceptance questions
def test_field_impact_question(client: TestClient) -> None:
    card, a = answer(client, "What is affected if CUST-ACCT-NO changes length?")
    assert (card["intent"], card["source"], card["autoRun"], card["runAs"]) == \
        ("field_impact", "template", True, "impact")
    assert card["params"]["id"] == "Field:CUST-ACCT-NO" and card["params"]["change"] == "length"
    assert card["matchedEntities"][0]["context"] == "Field in copybook CUSTREC"
    c = labels(a)
    assert (c["Table"], c["BusinessRule"], c["Job"], c["Unknown"]) == (3, 6, 4, 2)
    assert sum(1 for r in a["rows"] if r["note"].startswith("Must change")) == 25
    assert c["Program"] == 30  # 25 use the field + 5 only include its copybook
    assert a["answerSummary"].startswith("25 programs use this field (5 more")


def test_who_depends_on_acctupd(client: TestClient) -> None:
    card, a = answer(client, "Which programs depend on ACCTUPD?")
    assert (card["intent"], card["autoRun"]) == ("who_calls", True)
    progs = [r for r in a["rows"] if r["label"] == "Program"]
    assert sum(1 for r in progs if r["hop"] == 1) == 28  # ACCTUPD's fan-in
    assert all(r["direction"] == "upstream" for r in a["nodes"] if r["id"] != "Program:ACCTUPD")
    assert a["anchor"]["id"] == "Program:ACCTUPD"
    # every caller is drawn with the line that explains it
    assert sum(1 for e in a["edges"] if e["type"] == "CALLS" and
               e["target"] == "Program:ACCTUPD") == 28


def test_rules_for_cust_master(client: TestClient) -> None:
    card, a = answer(client, "Which business rules relate to CUST_MASTER?")
    assert (card["intent"], card["autoRun"]) == ("rules_for_table", True)
    rules = sorted(r["name"] for r in a["rows"] if r["label"] == "BusinessRule")
    assert rules == ["BR-001", "BR-002", "BR-003", "BR-006"]
    derived = [e for e in a["edges"] if e["props"].get("derived") and e["type"] == "GOVERNS"]
    assert len(derived) == 2 and all("CUST-ACCT-NO" in e["props"]["via"] for e in derived)


def test_path_lncalc01_to_cust_master(client: TestClient) -> None:
    card, a = answer(client, "How does LNCALC01 reach CUST_MASTER?")
    assert (card["intent"], card["autoRun"]) == ("path_between", True)
    assert [r["name"] for r in a["rows"]] == ["LNCALC01", "LNACCT01", "ACCTINQ", "CUST_MASTER"]
    assert [e["type"] for e in a["edges"]] == ["CALLS", "CALLS", "READS"]
    assert "LNCALC01 calls LNACCT01, which calls ACCTINQ, which reads CUST_MASTER" in \
        a["answerSummary"]


def test_programs_nobody_calls(client: TestClient) -> None:
    card, a = answer(client, "Which programs nobody calls?")
    assert (card["intent"], card["autoRun"], card["params"]["kind"]) == \
        ("orphans", True, "programs")
    assert len(a["rows"]) == 6 and labels(a) == {"Program": 6}


def test_riskiest_programs_in_loans(client: TestClient) -> None:
    card, a = answer(client, "Show the riskiest programs in Loans.")
    assert (card["intent"], card["autoRun"], card["params"]["scope"]) == \
        ("high_risk", True, "Domain:LOANS")
    risks = [r["riskScore"] for r in a["rows"]]
    assert len(risks) == 10 and risks == sorted(risks, reverse=True)
    assert all(n["props"]["domain"] == "LOANS" for n in a["nodes"] if n["label"] == "Program")


# ------------------------------------------------------------------ routing: every template
@pytest.mark.parametrize(("question", "intent", "params"), [
    ("What does ACCTUPD depend on?", "depends_on", {"id": "Program:ACCTUPD"}),
    ("Who calls ACCTVAL?", "who_calls", {"id": "Program:ACCTVAL"}),
    ("Which programs use the CUSTREC copybook?", "who_calls", {"id": "Copybook:CUSTREC"}),
    ("Where is CUST-ACCT-NO used?", "field_usage", {"id": "Field:CUST-ACCT-NO"}),
    ("Which programs use CUST-ACCT-NO?", "field_usage", {"id": "Field:CUST-ACCT-NO"}),
    ("What breaks if I rename CUST-ACCT-NO?", "field_impact", {"change": "rename"}),
    ("What is affected if CUST-ACCT-NO changes to 9(12)?", "field_impact",
     {"change": "length", "newPic": "9(12)"}),
    ("What is affected if ACCTUPD changes?", "change_impact", {"id": "Program:ACCTUPD"}),
    ("Which rules does ACCTUPD implement?", "rules_for_table", {"id": "Program:ACCTUPD"}),
    ("What are the business rules in Loans?", "rules_for_domain", {"id": "Domain:LOANS"}),
    ("What programs are in ACCOUNTS-CORE?", "programs_in_module",
     {"id": "Module:ACCOUNTS-CORE"}),
    ("Which programs write CUST_MASTER?", "table_writers", {"id": "Table:CUST_MASTER"}),
    ("Which tables are written by more than one program?", "table_writers", {"id": None}),
    ("Which data items are never used?", "orphans", {"kind": "fields"}),
    ("What are the 5 riskiest programs?", "high_risk", {"top": 5, "scope": None}),
    ("Which jobs run ACCTUPD?", "jobs_running", {"id": "Program:ACCTUPD"}),
    ("When does PAYPOST run?", "jobs_running", {"id": "Program:PAYPOST"}),
])
def test_routes_to_template(client: TestClient, question: str, intent: str, params: dict) -> None:
    card = ask(client, question)
    assert card["intent"] == intent, card
    for k, v in params.items():
        assert card["params"][k] == v
    assert card["autoRun"] and card["queryToken"]


def test_every_template_answers(client: TestClient) -> None:
    """Each template runs on the demo data and returns something, with a summary."""
    questions = {t: t_.examples[0] for t, t_ in TEMPLATES.items()}
    for intent, q in questions.items():
        card, a = answer(client, q)
        assert card["intent"] == intent, (q, card["intent"])
        assert a["rows"] and a["answerSummary"], intent
        assert a["cypher"] == card["cypher"]  # what runs is what the card showed


# ------------------------------------------------------------------ entity linking
def test_linker_fuzzy_words_and_typos(client: TestClient) -> None:
    card = ask(client, "Where is cust acct no used?")  # spaces for hyphens
    assert card["params"]["id"] == "Field:CUST-ACCT-NO" and not card["ambiguities"]
    typo = ask(client, "Who calls ACCTUPDD?")  # one letter too many
    assert typo["params"]["id"] == "Program:ACCTUPD"
    assert not typo["autoRun"] and typo["queryToken"]  # unsure: the user confirms with Run


def test_ambiguous_name_asks_which_one(client: TestClient) -> None:
    card = ask(client, "Which rules relate to acct_no?")  # a column in two tables
    assert card["ambiguities"] and not card["autoRun"] and card["queryToken"] is None
    ids = {o["id"] for o in card["ambiguities"][0]["options"]}
    assert ids == {"Column:ACCT_BAL.acct_no", "Column:TXN_HIST.acct_no"}
    picked = ask(client, "Which rules relate to acct_no?",
                 choices={"acct_no": "Column:TXN_HIST.acct_no"})
    assert picked["params"]["id"] == "Column:TXN_HIST.acct_no" and picked["autoRun"]


def test_owner_in_the_question_settles_a_repeated_name(client: TestClient) -> None:
    card = ask(client, "What is affected if 2200-READ-ACCOUNT in ACCTUPD changes?")
    assert card["params"]["id"] == "Paragraph:ACCTUPD.2200-READ-ACCOUNT"
    assert not card["ambiguities"]


def test_no_template_is_honest(client: TestClient) -> None:
    card = ask(client, "Which online programs read more than 3 tables?")
    assert card["source"] == "none" and card["queryToken"] is None and not card["autoRun"]
    assert card["suggestions"] and card["message"]
    one = ask(client, "ACCTUPD")  # just a name: suggest what can be asked about it
    assert "Which programs depend on ACCTUPD?" in one["suggestions"]


# ------------------------------------------------------------------ safety of /ask/run
@pytest.mark.parametrize(("body", "status"), [
    ({"intent": "who_calls", "params": {"id": "Program:ACCTUPD'}) DETACH DELETE n //"}}, 422),
    ({"intent": "who_calls", "params": {"id": "Field:CUST-ACCT-NO"}}, 422),  # wrong type
    ({"intent": "who_calls", "params": {"id": "Program:ACCTUPD", "cypher": "MATCH (n) DELETE n"}},
     422),  # unknown setting
    ({"intent": "drop_everything", "params": {}}, 422),
    ({"intent": "field_impact", "params": {"id": "Field:CUST-ACCT-NO", "change": "explode"}}, 422),
    ({"intent": "field_impact", "params": {"id": "Field:CUST-ACCT-NO", "newPic": "9'}) SET x=1"}},
     422),
    ({"queryToken": "not-a-real-token"}, 404),
    ({"intent": "who_calls", "params": {"id": "Program:NOSUCHPGM"}}, 404),
    ({"intent": "path_between", "params": {"from": "Program:ACCTUPD", "to": "Program:ACCTUPD"}},
     422),
])
def test_run_rejects_tampering(client: TestClient, body: dict, status: int) -> None:
    run(client, body, status)


def test_run_with_edited_params_rebuilds_the_query(client: TestClient) -> None:
    a = run(client, {"intent": "who_calls", "params": {"id": "Program:ACCTUPD", "depth": 99}})
    assert a["params"]["depth"] == 5 and "*1..5]" in a["cypher"]  # clamped, not trusted
    card = ask(client, "Which programs depend on ACCTUPD?")
    one = run(client, {"queryToken": card["queryToken"], "params": {"depth": 1}})
    assert all(r["hop"] == 1 for r in one["rows"])


WRITE = re.compile(r"\b(CREATE|MERGE|DELETE|DETACH|SET|REMOVE|DROP|LOAD\s+CSV|FOREACH)\b", re.I)


def test_template_cypher_is_read_only_and_parameterised() -> None:
    samples = {"id": "Program:ACCTUPD", "from": "Program:LNCALC01", "to": "Table:CUST_MASTER",
               "scope": "Domain:LOANS"}
    for t in TEMPLATES.values():
        raw = {p.name: samples.get(p.name) for p in t.entity_params()}
        if t.intent in ("field_impact", "field_usage"):
            raw["id"] = "Field:CUST-ACCT-NO"
        if t.intent in ("rules_for_domain",):
            raw["id"] = "Domain:LOANS"
        if t.intent in ("programs_in_module",):
            raw["id"] = "Module:ACCOUNTS-CORE"
        if t.intent in ("table_writers",):
            raw["id"] = "Table:CUST_MASTER"
        text = t.cypher(validate(t, raw))
        assert not WRITE.search(text), t.intent
        assert "ACCTUPD" not in text and "CUST_MASTER" not in text  # values are $parameters
