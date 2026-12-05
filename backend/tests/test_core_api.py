"""Tests for the Phase 2 endpoints, against the seeded demo database."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.db import cache, driver, queries


def get(client: TestClient, url: str, status: int = 200, **kw):
    r = client.get(url, **kw)
    assert r.status_code == status, r.text
    return r.json()


# ---------------------------------------------------------------- connect
def test_connect_demo_returns_schema(client: TestClient) -> None:
    r = client.post("/api/connect", json={"demo": True})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["connected"] is True and body["database"] == "neo4j"
    assert body["schema"]["nodeCount"] > 3000
    assert "password" not in r.text


def test_connect_rejects_bad_input(client: TestClient) -> None:
    assert client.post("/api/connect", json={}).status_code == 422
    r = client.post("/api/connect", json={"uri": "http://evil.example", "user": "u",
                                          "password": "p"})
    assert r.status_code == 422  # only bolt/neo4j schemes


def test_connect_wrong_password_is_401_and_keeps_old_connection(client: TestClient) -> None:
    r = client.post("/api/connect", json={"uri": "bolt://neo4j:7687", "user": "neo4j",
                                          "password": "definitely-wrong"})
    assert r.status_code == 401
    assert "definitely-wrong" not in r.text
    assert get(client, "/api/schema")["nodeCount"] > 3000  # still connected to the demo DB


# ---------------------------------------------------------------- schema
def test_schema(client: TestClient) -> None:
    s = get(client, "/api/schema")
    labels = {i["name"]: i["count"] for i in s["labels"]}
    assert labels["Domain"] == 7 and 200 <= labels["Program"] <= 500
    assert {i["name"] for i in s["relationshipTypes"]} >= {"CALLS", "DEPENDS_ON", "USES_FIELD"}
    assert s["gdsAvailable"] is True and s["communityMethod"] in ("louvain", "module")


# ---------------------------------------------------------------- search
def test_search_cust_acct_finds_field_in_copybook(client: TestClient) -> None:
    hits = get(client, "/api/search", params={"q": "CUST-ACCT"})
    top = next(h for h in hits if h["id"] == "Field:CUST-ACCT-NO")
    assert top["context"] == "Field in copybook CUSTREC"
    assert top["label"] == "Field"


def test_search_exact_name_ranks_first(client: TestClient) -> None:
    hits = get(client, "/api/search", params={"q": "acctupd"})
    assert hits[0]["id"] == "Program:ACCTUPD"
    assert hits[0]["context"].endswith("program in module ACCOUNTS-CORE")


def test_search_type_filter_and_limit(client: TestClient) -> None:
    hits = get(client, "/api/search", params={"q": "acct", "types": "Table,Column", "limit": 5})
    assert 0 < len(hits) <= 5 and {h["label"] for h in hits} <= {"Table", "Column"}
    hits = get(client, "/api/search", params=[("q", "acct"), ("types", "Table"), ("types", "Job")])
    assert {h["label"] for h in hits} <= {"Table", "Job"}


def test_search_typo_is_tolerated(client: TestClient) -> None:
    hits = get(client, "/api/search", params={"q": "CUSTREX"})  # one letter off
    assert any(h["id"] == "Copybook:CUSTREC" for h in hits)


def test_search_survives_lucene_syntax(client: TestClient) -> None:
    for q in ['"', "AND OR", "((", "a:b*", "~~", "\\"]:
        assert client.get("/api/search", params={"q": q}).status_code == 200


def test_search_validates_input(client: TestClient) -> None:
    assert client.get("/api/search").status_code == 422
    assert client.get("/api/search", params={"q": "x", "types": "Bogus"}).status_code == 422
    assert client.get("/api/search", params={"q": "x", "limit": 1000}).status_code == 422


# ---------------------------------------------------------------- overview
def test_overview_domains(client: TestClient) -> None:
    o = get(client, "/api/overview", params={"level": "domain"})
    assert 6 <= len(o["nodes"]) <= 8 and all(n["label"] == "Domain" for n in o["nodes"])
    accounts = next(n for n in o["nodes"] if n["name"] == "ACCOUNTS")
    assert accounts["props"]["programCount"] > 30 and accounts["props"]["riskMax"] == 78
    assert o["edges"] and all(e["type"] == "DEPENDS_ON" for e in o["edges"])
    ids = {n["id"] for n in o["nodes"]}
    assert all(e["source"] in ids and e["target"] in ids and e["source"] != e["target"]
               for e in o["edges"])


def test_overview_modules_and_domain_filter(client: TestClient) -> None:
    allm = get(client, "/api/overview", params={"level": "module"})
    assert len(allm["nodes"]) == 24
    assert all(n["parent"] == f"Domain:{n['props']['domain']}" for n in allm["nodes"])
    only = get(client, "/api/overview", params={"level": "module", "domain": "LOANS"})
    assert only["nodes"] and {n["props"]["domain"] for n in only["nodes"]} == {"LOANS"}
    assert all(e["source"].startswith("Module:") for e in only["edges"])
    assert client.get("/api/overview", params={"level": "x"}).status_code == 422


# ---------------------------------------------------------------- expand
def test_expand_walks_the_hierarchy(client: TestClient) -> None:
    root = get(client, "/api/expand/System:LEGACY-BANK")
    assert len(root["nodes"]) == 7 and all(n["parent"] == "System:LEGACY-BANK"
                                           for n in root["nodes"])
    mods = get(client, "/api/expand/Domain:ACCOUNTS")
    assert "Module:ACCOUNTS-CORE" in {n["id"] for n in mods["nodes"]}
    progs = get(client, "/api/expand/Module:ACCOUNTS-CORE")
    assert "Program:ACCTUPD" in {n["id"] for n in progs["nodes"]}
    paras = get(client, "/api/expand/Program:ACCTUPD")
    assert {"0000-MAIN", "9999-EXIT"} <= {n["name"] for n in paras["nodes"]}
    assert all(e["type"] == "CONTAINS" and e["source"] == "Program:ACCTUPD"
               for e in paras["edges"])
    fields = get(client, "/api/expand/Paragraph:ACCTUPD.2200-READ-ACCOUNT")
    assert any(n["id"] == "Field:CUST-ACCT-NO" for n in fields["nodes"])


def test_expand_pagination(client: TestClient) -> None:
    page1 = get(client, "/api/expand/Module:ACCOUNTS-CORE", params={"limit": 5})
    page2 = get(client, "/api/expand/Module:ACCOUNTS-CORE", params={"limit": 5, "offset": 5})
    assert len(page1["nodes"]) == 5 and page1["truncated"] is True
    assert page1["totalAvailable"] >= 10
    assert not {n["id"] for n in page1["nodes"]} & {n["id"] for n in page2["nodes"]}
    last = get(client, "/api/expand/Module:ACCOUNTS-CORE",
               params={"limit": 300, "offset": 0})
    assert last["truncated"] is False


def test_expand_limit_is_capped(client: TestClient) -> None:
    body = get(client, "/api/expand/Copybook:CUSTREC", params={"limit": 100000})
    assert len(body["nodes"]) <= 300


def test_expand_leaf_and_errors(client: TestClient) -> None:
    assert get(client, "/api/expand/Field:CUST-ACCT-NO")["nodes"] == []
    assert client.get("/api/expand/Program:NOPE").status_code == 404
    assert client.get("/api/expand/Bogus:ACCTUPD").status_code == 422
    assert client.get("/api/expand/nonsense").status_code == 422
    assert client.get("/api/expand/Program:X'}) DETACH DELETE (n) //").status_code == 422
    assert client.get("/api/expand/Domain:ACCOUNTS", params={"childType": "Zzz"}).status_code == 422


# ---------------------------------------------------------------- neighbors
def test_neighbors_both_directions(client: TestClient) -> None:
    n = get(client, "/api/neighbors/Program:ACCTUPD", params={"relTypes": "CALLS", "limit": 100})
    by_dir = {x["direction"] for x in n["nodes"]}
    assert by_dir == {"upstream", "downstream"}
    callers = [x for x in n["nodes"] if x["direction"] == "upstream"]
    assert len(callers) >= 25 and n["totalAvailable"] >= 28
    assert any(x["props"]["name"] == "ACCTVAL" and x["direction"] == "downstream"
               for x in n["nodes"])
    assert all(e["type"] == "CALLS" and e["confidence"] in ("certain", "inferred", "unresolved")
               and e["evidence"] for e in n["edges"])


def test_neighbors_direction_filter_limit_and_truncation(client: TestClient) -> None:
    out = get(client, "/api/neighbors/Program:ACCTUPD",
              params={"relTypes": "CALLS", "direction": "out"})
    assert all(e["source"] == "Program:ACCTUPD" for e in out["edges"])
    assert any(n["label"] == "Unknown" for n in out["nodes"])  # the unresolved dynamic call
    small = get(client, "/api/neighbors/Program:ACCTUPD", params={"limit": 3})
    assert len(small["edges"]) == 3 and small["truncated"] is True


def test_neighbors_validation(client: TestClient) -> None:
    assert client.get("/api/neighbors/Program:ACCTUPD", params={"relTypes": "DROP"}).status_code \
        == 422
    assert client.get("/api/neighbors/Program:ACCTUPD",
                      params={"direction": "sideways"}).status_code == 422
    assert client.get("/api/neighbors/Program:NOPE").status_code == 404


# ---------------------------------------------------------------- node
def test_node_program_knowledge_card(client: TestClient) -> None:
    d = get(client, "/api/node/Program:ACCTUPD")
    assert d["node"]["id"] == "Program:ACCTUPD" and d["node"]["props"]["type"] == "online"
    card = d["card"]
    assert len(card["purpose"]) > 150
    assert "ACCT_BAL" in card["outputs"] and "CUST_MASTER" in card["inputs"]
    assert card["owners"]["module"] == "ACCOUNTS-CORE"
    assert "NIGHTLY-POST" not in card["jobs"] and "transaction AC01" in card["jobs"]
    risk = card["risk"]
    assert risk["score"] == 78 and risk["band"] == "high" and len(risk["factors"]) == 6
    assert sum(f["weight"] for f in risk["factors"]) == 100
    assert round(sum(f["contribution"] for f in risk["factors"])) in (risk["score"] - 1,
                                                                      risk["score"],
                                                                      risk["score"] + 1)
    assert {"type": "CALLS", "direction": "in"}.items() <= next(
        c for c in d["relationCounts"] if c["type"] == "CALLS" and c["direction"] == "in"
    ).items()


def test_node_non_program_has_no_card_but_relation_counts(client: TestClient) -> None:
    d = get(client, "/api/node/Field:CUST-ACCT-NO")
    assert d["card"] is None and d["node"]["props"]["pic"] == "PIC 9(10)"
    types = {(c["type"], c["direction"]) for c in d["relationCounts"]}
    assert ("DEFINES", "in") in types and ("MAPS_TO", "out") in types
    assert "uid" not in d["node"]["props"] and "_label" not in d["node"]["props"]


def test_node_errors(client: TestClient) -> None:
    assert client.get("/api/node/Program:NOPE").status_code == 404
    assert client.get("/api/node/garbage").status_code == 422


# ---------------------------------------------------------------- infra
def test_responses_carry_timing_header(client: TestClient) -> None:
    assert int(client.get("/api/schema").headers["X-Query-Time-Ms"]) >= 0


def test_results_are_cached(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    calls = 0
    real = queries.run_read

    async def counting(*a, **k):
        nonlocal calls
        calls += 1
        return await real(*a, **k)

    monkeypatch.setattr(queries, "run_read", counting)
    cache.clear_all()
    get(client, "/api/overview", params={"level": "domain"})
    first = calls
    get(client, "/api/overview", params={"level": "domain"})
    assert first >= 1 and calls == first  # second call served from the cache
    get(client, "/api/schema")
    get(client, "/api/schema")
    assert calls > first


def test_not_connected_is_503(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    cache.clear_all()
    monkeypatch.setattr(driver, "_driver", None)
    r = client.get("/api/schema")
    assert r.status_code == 503 and "connect" in r.json()["detail"].lower()


def test_slow_query_times_out_with_504(client: TestClient,
                                       monkeypatch: pytest.MonkeyPatch) -> None:
    from app.config import get_settings

    async def slow() -> dict:
        await driver.run_read("UNWIND range(1, 500000000) AS x RETURN count(x) AS c")
        return {}

    client.app.add_api_route("/api/_test_slow", slow)
    monkeypatch.setattr(get_settings(), "query_timeout_s", 0.5)
    r = client.get("/api/_test_slow")
    assert r.status_code == 504 and "too long" in r.json()["detail"]


def test_edges_between_visible_nodes(client: TestClient) -> None:
    ids = [f"Program:{n}" for n in ("ACCTUPD", "ACCTINQ", "LNACCT01", "LNCALC01")]
    body = client.post("/api/edges", json={"ids": ids + ["Table:CUST_MASTER"]}).json()
    pairs = {(e["source"], e["target"], e["type"]) for e in body["edges"]}
    assert ("Program:ACCTUPD", "Program:ACCTINQ", "CALLS") in pairs
    assert ("Program:LNCALC01", "Program:LNACCT01", "CALLS") in pairs
    assert ("Program:ACCTINQ", "Table:CUST_MASTER", "READS") in pairs
    assert all(e["type"] not in ("CONTAINS", "HAS_MODULE", "HAS_DOMAIN") for e in body["edges"])
    # Unresolved calls bring their "?" node along, drawn as unresolved.
    unknown = [n for n in body["nodes"] if n["label"] == "Unknown"]
    assert unknown
    assert any(e["confidence"] == "unresolved" and e["target"] == unknown[0]["id"]
               for e in body["edges"])


def test_edges_validates_ids(client: TestClient) -> None:
    assert client.post("/api/edges", json={"ids": ["Program:A' OR 1=1"]}).status_code == 422
    assert client.post("/api/edges", json={"ids": []}).status_code == 422
    plain = client.post("/api/edges", json={"ids": ["Program:ACCTUPD"], "includeUnknown": False})
    assert plain.status_code == 200 and plain.json()["nodes"] == []
