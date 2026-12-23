"""Expert verification (D-078): the only write. Runs against the seeded demo database and always
puts the graph back (unverify_all) so the other tests keep seeing the demo story."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.db import verify as db_verify

FIELD = {"fieldName": "CUST-ACCT-NO", "changeType": "length"}
WHO = {"expert": "Test Expert", "reason": "WS-PGM-NAME is moved from a constant at line 770."}


def post(client: TestClient, url: str, body: dict[str, Any]) -> dict[str, Any]:
    r = client.post(url, json=body)
    assert r.status_code == 200, r.text
    return r.json()


def audit_id(client: TestClient, hint: str) -> str:
    """The `?` node of a demo unresolved call, from the action plan's manual-audit bucket."""
    plan = post(client, "/api/field-impact", FIELD)["actions"]
    return next(i["id"] for i in plan["manualAudit"] if hint in i["name"])


@pytest.fixture
def restore(client: TestClient) -> Iterator[None]:
    """Undo every verification after the test, on the app's own event loop."""
    yield
    client.portal.call(db_verify.unverify_all)  # type: ignore[union-attr]


def test_verify_resolves_the_call_everywhere_and_undo_restores_it(
        client: TestClient, restore: None) -> None:
    before = post(client, "/api/field-impact", FIELD)
    assert len(before["unresolved"]) == 2
    uid = audit_id(client, "WS-PGM-NAME")

    v = post(client, "/api/verify", {"unknownId": uid, "target": "lnacct01", **WHO})
    assert (v["source"], v["target"], v["hint"]) == ("ACCTUPD", "LNACCT01", "CALL WS-PGM-NAME")
    assert v["evidence"] == "ACCTUPD.cbl:778" and v["expert"] == "Test Expert"
    assert v["riskRefreshed"] is True and v["verifiedAt"].endswith("+00:00")

    # Field impact: one call left to audit, the verified one in the audit trail, more certain.
    after = post(client, "/api/field-impact", FIELD)
    assert [u["hint"] for u in after["unresolved"]] == ["CALL WS-ROUTE-PGM"]
    assert len(after["actions"]["manualAudit"]) == 1
    assert [(c["source"], c["target"], c["expert"]) for c in after["verified"]] == \
        [("ACCTUPD", "LNACCT01", "Test Expert")]
    assert after["actions"]["confidencePct"] >= before["actions"]["confidencePct"]
    assert any("1 call couldn't be resolved" in r for r in after["actions"]["tier"]["reasons"])
    assert uid not in {n["id"] for n in after["nodes"]}  # the `?` node is gone

    # Generic impact follows CALLS: a solid, certain link carrying who, when and why.
    g = post(client, "/api/impact", {"nodeId": "Program:ACCTUPD", "direction": "down",
                                     "maxDepth": 1})
    link = next(e for e in g["edges"] if e["source"] == "Program:ACCTUPD"
                and e["target"] == "Program:LNACCT01" and e["props"].get("verified"))
    assert link["confidence"] == "certain" and link["evidence"] == "ACCTUPD.cbl:778"
    assert link["props"]["verifiedBy"] == "Test Expert"

    # The second attempt on the same call finds nothing left to verify.
    r = client.post("/api/verify", json={"unknownId": uid, "target": "LNACCT01", **WHO})
    assert r.status_code == 404

    assert client.portal.call(db_verify.unverify_all) == 1  # type: ignore[union-attr]
    again = post(client, "/api/field-impact", FIELD)
    assert len(again["unresolved"]) == 2 and again["verified"] == []
    assert again["actions"]["confidencePct"] == before["actions"]["confidencePct"]
    assert again["actions"]["totalLinks"] == before["actions"]["totalLinks"]


def test_verify_a_call_with_no_candidates_by_typing_the_program(
        client: TestClient, restore: None) -> None:
    uid = audit_id(client, "WS-ROUTE-PGM")
    v = post(client, "/api/verify", {"unknownId": uid, "target": "ACCTVAL", **WHO})
    assert (v["source"], v["target"]) == ("PAYPOST", "ACCTVAL")


def test_verify_refuses_bad_targets_and_bad_input(client: TestClient, restore: None) -> None:
    uid = audit_id(client, "WS-PGM-NAME")
    r = client.post("/api/verify", json={"unknownId": uid, "target": "NOSUCHPGM", **WHO})
    assert r.status_code == 404 and "NOSUCHPGM" in r.json()["detail"]
    r = client.post("/api/verify", json={"unknownId": uid, "target": "ACCTUPD", **WHO})
    assert r.status_code == 422  # a program can't call itself
    r = client.post("/api/verify", json={"unknownId": "Unknown:NOPE", "target": "ACCTVAL", **WHO})
    assert r.status_code == 404
    for bad in ({"unknownId": "Program:ACCTUPD"},  # only `?` nodes
                {"target": "ACCT VAL) DETACH DELETE n //"},  # not a program name
                {"expert": "x"}, {"reason": "short"},  # too short
                {"expert": "Eve\nINFO forged log line"}):  # one line only
        r = client.post("/api/verify", json={"unknownId": uid, "target": "ACCTVAL", **WHO,
                                             **bad})
        assert r.status_code == 422, bad
    assert client.portal.call(db_verify.count_verified) == 0  # type: ignore[union-attr]


def test_hosted_copy_is_read_only(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(get_settings(), "hosted", True)
    r = client.post("/api/verify", json={"unknownId": "Unknown:U001", "target": "LNACCT01",
                                         **WHO})
    assert r.status_code == 403 and "read-only" in r.json()["detail"]


def test_split_statements_matches_the_seed() -> None:
    text = "// note\nMATCH (n) SET n.a = 1;\n\nMATCH (m)\nSET m.b = 2;\n"
    assert db_verify.split_statements(text) == ["MATCH (n) SET n.a = 1", "MATCH (m)\nSET m.b = 2"]
