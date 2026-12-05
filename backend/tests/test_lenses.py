"""Phase 7 lens endpoints (BUILD_PLAN 13.2): knowledge cards and the dependency matrix."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

EVERY_KIND = [
    "Program:ACCTUPD", "Field:CUST-ACCT-NO", "Table:CUST_MASTER", "Copybook:CUSTREC",
    "BusinessRule:BR-001", "Job:NIGHTLY-POST", "Module:ACCOUNTS-CORE", "Domain:ACCOUNTS",
    "Paragraph:ACCTUPD.2200-READ-ACCOUNT", "Column:CUST_MASTER.cust_acct_no", "Transaction:AC01",
    "System:LEGACY-BANK",
]


def cards(client: TestClient, ids: list[str]) -> dict[str, dict]:
    r = client.post("/api/cards", json={"ids": ids})
    assert r.status_code == 200, r.text
    return {c["id"]: c for c in r.json()}


def section(card: dict, title: str) -> dict:
    return next(s for s in card["sections"] if s["title"] == title)


def test_every_kind_gets_a_purpose_and_sections(client: TestClient):
    got = cards(client, EVERY_KIND)
    assert list(got) == EVERY_KIND  # in the order asked
    for c in got.values():
        assert c["purpose"] and c["purpose"][0].isupper(), c
        assert 1 <= len(c["sections"]) <= 6, c
        for s in c["sections"]:
            assert s["items"] and len(s["items"]) <= 6 and s["total"] >= len(s["items"]), s


def test_program_card_says_the_real_facts(client: TestClient):
    c = cards(client, ["Program:ACCTUPD"])["Program:ACCTUPD"]
    assert c["riskScore"] == 78 and c["riskBand"] == "high" and c["where"] == "ACCOUNTS-CORE"
    assert set(section(c, "Reads (inputs)")["items"]) == {"CUST_MASTER", "STMT_HDR"}
    assert set(section(c, "Writes (outputs)")["items"]) == {"ACCT_BAL", "STMT_HDR", "TXN_HIST"}
    assert section(c, "Called by")["total"] == 28
    assert "CUST-ACCT-NO" in section(c, "Data items it uses (fields)")["items"] or \
        section(c, "Data items it uses (fields)")["total"] > 6
    assert [s["title"] for s in c["sections"]][:2] == ["Reads (inputs)", "Writes (outputs)"]


def test_field_card_skips_the_paragraph_level(client: TestClient):
    c = cards(client, ["Field:CUST-ACCT-NO"])["Field:CUST-ACCT-NO"]
    assert c["purpose"] == "Data item (level 05), PIC 9(10), in copybook CUSTREC."
    assert section(c, "Used by programs")["total"] == 25  # the demo story's number
    assert section(c, "Stored in (column)")["items"] == [
        "ACCT_BAL.acct_no", "CUST_MASTER.cust_acct_no", "TXN_HIST.acct_no"]
    assert section(c, "Business rules")["items"] == ["BR-001", "BR-002"]


def test_things_without_an_area_take_it_from_what_they_belong_to(client: TestClient):
    got = cards(client, ["Field:CUST-ACCT-NO", "Column:CUST_MASTER.cust_acct_no",
                         "Job:NIGHTLY-POST", "Transaction:AC01", "Domain:ACCOUNTS"])
    assert {c["domain"] for c in got.values()} == {"ACCOUNTS"}


def test_cards_validate_their_input(client: TestClient):
    assert client.post("/api/cards", json={"ids": []}).status_code == 422
    assert client.post("/api/cards", json={"ids": ["Program:ACCT UPD"]}).status_code == 422
    assert client.post("/api/cards", json={"ids": [f"Program:P{i}" for i in range(151)]}) \
        .status_code == 422
    assert cards(client, ["Program:NOPE99", "Program:ACCTVAL"]).keys() == {"Program:ACCTVAL"}


def test_module_matrix_matches_depends_on(client: TestClient):
    m = client.get("/api/matrix").json()
    assert m["level"] == "module" and len(m["rows"]) == 24 and len(m["cells"]) == 194
    ids = {r["id"] for r in m["rows"]}
    for c in m["cells"]:
        assert c["source"] in ids and c["target"] in ids and c["source"] != c["target"]
        assert c["weight"] == c["certain"] + c["inferred"] + c["unresolved"]
    assert all(r["cluster"] is not None and r["size"] > 0 for r in m["rows"])


@pytest.mark.parametrize("pick", ["heaviest", "most_unresolved"])
def test_a_cells_links_add_up_to_its_weight(client: TestClient, pick: str):
    cells = client.get("/api/matrix").json()["cells"]
    key = "weight" if pick == "heaviest" else "unresolved"
    cell = max(cells, key=lambda c: c[key])
    links = client.get("/api/matrix/links",
                       params={"source": cell["source"], "target": cell["target"]}).json()
    assert len(links) == cell["weight"]
    assert sum(link["kind"] == "unresolved" for link in links) == cell["unresolved"]
    assert all(link["evidence"] for link in links if link["kind"] != "unresolved")
    assert all(link["via"] for link in links if link["kind"] == "data")


def test_program_level_matrix_inside_a_module(client: TestClient):
    m = client.get("/api/matrix", params={"module": "Module:ACCOUNTS-CORE"}).json()
    assert m["level"] == "program" and m["scope"] == "Module:ACCOUNTS-CORE"
    names = {r["name"] for r in m["rows"]}
    assert len(names) == 10 and "ACCTUPD" in names
    cell = next(c for c in m["cells"]
                if c["source"] == "Program:ACCTUPD" and c["target"] == "Program:ACCTVAL")
    links = client.get("/api/matrix/links",
                       params={"source": cell["source"], "target": cell["target"]}).json()
    assert len(links) == cell["weight"] and any(lk["kind"] == "calls" for lk in links)


def test_matrix_rejects_bad_scopes(client: TestClient):
    assert client.get("/api/matrix", params={"module": "Program:ACCTUPD"}).status_code == 422
    assert client.get("/api/matrix", params={"module": "Module:NOPE"}).status_code == 404
    assert client.get("/api/matrix/links", params={
        "source": "Module:ACCOUNTS-CORE", "target": "Program:ACCTUPD"}).status_code == 422
    assert client.get("/api/matrix/links", params={
        "source": "Table:CUST_MASTER", "target": "Table:ACCT_BAL"}).status_code == 422
