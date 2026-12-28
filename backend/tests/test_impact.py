"""Phase 4: impact analysis (generic traversal, field mode, SSE stream), against the demo DB."""

from __future__ import annotations

import json
from collections import Counter

import pytest
from fastapi.testclient import TestClient

FIELD = {"fieldName": "CUST-ACCT-NO"}


def post(client: TestClient, url: str, body: dict, status: int = 200):
    r = client.post(url, json=body)
    assert r.status_code == status, r.text
    return r.json()


def events(client: TestClient, params: dict) -> list[tuple[str, dict]]:
    """Read a whole SSE response into (event, data) pairs."""
    out: list[tuple[str, dict]] = []
    with client.stream("GET", "/api/impact/stream", params=params) as r:
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/event-stream")
        event = None
        for line in r.iter_lines():
            if line.startswith("event: "):
                event = line[7:]
            elif line.startswith("data: ") and event:
                out.append((event, json.loads(line[6:])))
    return out


def _require_synthetic(client: TestClient) -> None:
    ds = client.get("/api/health").json().get("dataset")
    if ds != "synthetic":
        pytest.skip(f"requires synthetic dataset (active: {ds!r})")


# ------------------------------------------------------------------ field mode: the acceptance
def test_field_impact_cust_acct_no_matches_the_demo_story(client: TestClient) -> None:
    _require_synthetic(client)
    d = post(client, "/api/field-impact", FIELD)
    c = d["counts"]
    assert (c["programsUsing"], c["programsIncludeOnly"]) == (25, 5)
    assert (c["tables"], c["rules"], c["jobs"], c["unresolved"]) == (3, 6, 4, 2)
    assert c["programsViaTables"] == 0 and c["transactions"] == 2
    assert d["summary"]["text"] == ("25 programs use this field (5 more only include its "
                                    "copybook), 3 tables, 6 rules, 4 batch jobs. 2 calls "
                                    "couldn't be resolved.")
    assert sorted(n["name"] for n in d["nodes"] if n["label"] == "Table") == \
        ["ACCT_BAL", "CUST_MASTER", "TXN_HIST"]
    assert sorted(s["name"] for s in d["testScope"] if s["label"] == "Job") == \
        ["DAILY-RECON", "EOM-STMT", "NIGHTLY-POST", "WEEKLY-CUST-SYNC"]
    assert {u["hint"] for u in d["unresolved"]} == {"CALL WS-PGM-NAME", "CALL WS-ROUTE-PGM"}
    assert all(u["evidence"].endswith(tuple("0123456789")) for u in d["unresolved"])


def test_field_impact_checklist_and_shape(client: TestClient) -> None:
    d = post(client, "/api/field-impact", {**FIELD, "newPic": "9(12)"})
    tags = Counter(i["tag"] for i in d["checklist"])
    assert tags == {"must_change": 25, "must_test": 5}
    first = d["checklist"][0]
    assert first["tag"] == "must_change" and first["usesField"] and first["paragraphs"]
    assert "PIC 9(10) → PIC 9(12)" in next(i for i in d["checklist"] if i["usesField"])["reason"]
    only = [i for i in d["checklist"] if not i["usesField"]]
    assert all("never uses CUST-ACCT-NO" in i["reason"] for i in only)
    # every edge joins two returned nodes; every node but the start is downstream with a hop
    ids = {n["id"] for n in d["nodes"]}
    assert all(e["source"] in ids and e["target"] in ids for e in d["edges"])
    assert all(n["hop"] in (1, 2, 3, 4) and n["direction"] == "downstream"
               for n in d["nodes"] if n["id"] != "Field:CUST-ACCT-NO")
    conf = Counter(e["confidence"] for e in d["edges"])
    assert conf["inferred"] >= 1 and conf["unresolved"] == 2  # dashed and dotted both appear
    assert 0.8 < d["summary"]["certainShare"] < 1


def test_field_impact_action_plan_matches_the_demo_story(client: TestClient) -> None:
    """D-076: red 25, amber 5 programs + 4 jobs + 2 transactions, green 0, audit 2."""
    d = post(client, "/api/field-impact", FIELD)
    a = d["actions"]
    assert a["basis"] == "field"
    assert len(a["mustChange"]) == 25 and len(a["safe"]) == 0 and len(a["manualAudit"]) == 2
    labels = Counter(i["label"] for i in a["mustTest"])
    assert labels == {"Program": 5, "Job": 4, "Transaction": 2}
    edges = Counter(e["confidence"] for e in d["edges"])
    assert a["totalLinks"] == sum(edges.values()) and a["certainLinks"] == edges["certain"]
    assert a["confidencePct"] == edges["certain"] * 100 // sum(edges.values())
    ids = {n["id"] for n in d["nodes"]}
    assert all(i["id"] in ids for b in ("mustChange", "mustTest", "manualAudit") for i in a[b])


def test_field_impact_approval_tier_is_controlled(client: TestClient) -> None:
    """D-077: the account number is sensitive and 2 calls are unresolved, so tier 3."""
    t = post(client, "/api/field-impact", FIELD)["actions"]["tier"]
    assert (t["level"], t["approver"]) == (3, "Change board")
    assert "CUST-ACCT-NO" in t["sensitive"]
    assert {s.split(".")[0] for s in t["sensitive"] if "." in s} == \
        {"ACCT_BAL", "CUST_MASTER", "TXN_HIST"}  # its three mapped columns
    assert t["reasons"][0].startswith("Reaches sensitive data")
    assert any("2 calls couldn't be resolved" in r for r in t["reasons"])
    assert any("30 programs to change or re-test" in r for r in t["reasons"])


def test_generic_impact_action_plan(client: TestClient) -> None:
    d = post(client, "/api/impact", {"nodeId": "Program:ACCTUPD", "maxDepth": 2})
    a = d["actions"]
    assert a["basis"] == "generic" and [i["id"] for i in a["mustChange"]] == ["Program:ACCTUPD"]
    reached = {n["id"] for n in d["nodes"]
               if n["label"] in ("Program", "Job", "Transaction") and n["hop"]}
    assert {i["id"] for i in a["mustTest"]} == reached
    assert a["safe"] == [] and len(a["manualAudit"]) == len(d["unresolved"])
    assert a["tier"]["level"] in (1, 2, 3) and a["tier"]["reasons"]


def test_field_impact_by_node_id_and_change_types(client: TestClient) -> None:
    d = post(client, "/api/field-impact", {"nodeId": "Field:CUST-ACCT-NO", "changeType": "rename"})
    assert d["changeType"] == "rename" and d["counts"]["programsUsing"] == 25
    assert all("new name" in i["reason"] for i in d["checklist"] if i["usesField"])


def test_field_impact_without_inferred_links_says_what_it_hid(client: TestClient) -> None:
    d = post(client, "/api/field-impact", {**FIELD, "includeInferred": False})
    assert d["counts"]["hiddenInferred"] > 0
    assert not [e for e in d["edges"] if e["confidence"] == "inferred"]
    assert d["counts"]["unresolved"] == 2  # unresolved calls are never dropped


def test_field_impact_depth_limits_the_hops(client: TestClient) -> None:
    d = post(client, "/api/field-impact", {**FIELD, "maxDepth": 1})
    assert {n["hop"] for n in d["nodes"]} == {0, 1}


@pytest.mark.parametrize("body,status", [
    ({}, 422),
    ({"nodeId": "Program:ACCTUPD"}, 422),
    ({"fieldName": "NO-SUCH-FIELD"}, 404),
    ({**FIELD, "changeType": "explode"}, 422),
    ({**FIELD, "newPic": "9(12); DROP"}, 422),
])
def test_field_impact_rejects_bad_input(client: TestClient, body: dict, status: int) -> None:
    post(client, "/api/field-impact", body, status)


# ------------------------------------------------------------------ generic traversal
def test_impact_upstream_hop1_is_callers_jobs_and_reads(client: TestClient) -> None:
    d = post(client, "/api/impact", {"nodeId": "Program:ACCTUPD", "direction": "up",
                                     "maxDepth": 1})
    callers = client.get("/api/neighbors/Program:ACCTUPD",
                         params={"relTypes": "CALLS", "direction": "in", "limit": 300}).json()
    hop1 = [n for n in d["nodes"] if n["hop"] == 1 and n["label"] != "Unknown"]
    assert {n["id"] for n in callers["nodes"]} <= {n["id"] for n in hop1}
    assert {n["label"] for n in hop1} >= {"Program", "Transaction", "Table"}
    assert all(n["direction"] == "upstream" for n in hop1)
    assert d["start"]["id"] == "Program:ACCTUPD" and d["start"]["hop"] == 0
    assert d["risk"]["score"] == 78 and len(d["risk"]["factors"]) == 6


def test_impact_both_directions_and_hops(client: TestClient) -> None:
    d = post(client, "/api/impact", {"nodeId": "Program:ACCTUPD", "maxDepth": 2})
    dirs = Counter(n["direction"] for n in d["nodes"] if n["hop"])
    assert dirs["upstream"] > 0 and dirs["downstream"] > 0
    assert d["summary"]["maxHop"] <= 2  # `?` stubs one hop further don't count
    ids = {n["id"] for n in d["nodes"]}
    assert all(e["source"] in ids and e["target"] in ids for e in d["edges"])
    assert d["unresolved"] and all(u["from"] for u in d["unresolved"])


def test_impact_limit_truncates_honestly(client: TestClient) -> None:
    d = post(client, "/api/impact", {"nodeId": "Program:ACCTUPD", "maxDepth": 3, "limit": 20})
    assert d["truncated"] is True
    assert d["totalAvailable"] > 20
    assert len([n for n in d["nodes"] if n["label"] != "Unknown"]) <= 20


def test_impact_filters(client: TestClient) -> None:
    calls = post(client, "/api/impact", {"nodeId": "Program:ACCTUPD", "direction": "down",
                                         "relTypes": ["CALLS"], "maxDepth": 2})
    assert {e["type"] for e in calls["edges"]} == {"CALLS"}
    certain = post(client, "/api/impact", {"nodeId": "Program:ACCTUPD", "maxDepth": 2,
                                           "includeInferred": False})
    assert "inferred" not in {e["confidence"] for e in certain["edges"]}


def test_impact_other_start_labels(client: TestClient) -> None:
    for node in ("Table:CUST_MASTER", "Job:NIGHTLY-POST", "Module:ACCOUNTS-CORE",
                 "Copybook:CUSTREC", "BusinessRule:BR-001"):
        d = post(client, "/api/impact", {"nodeId": node, "maxDepth": 2})
        assert len(d["nodes"]) > 1, node


@pytest.mark.parametrize("body,status", [
    ({"nodeId": "Program:NOPE"}, 404),
    ({"nodeId": "Bogus:X"}, 422),
    ({"nodeId": "Program:ACCTUPD", "maxDepth": 6}, 422),
    ({"nodeId": "Program:ACCTUPD", "direction": "sideways"}, 422),
    ({"nodeId": "Program:ACCTUPD", "relTypes": ["DELETE"]}, 422),
    ({"nodeId": "Program:ACCTUPD') RETURN 1 //"}, 422),
])
def test_impact_rejects_bad_input(client: TestClient, body: dict, status: int) -> None:
    post(client, "/api/impact", body, status)


# ------------------------------------------------------------------ SSE stream
def test_stream_field_mode_hops_then_unresolved_summary_done(client: TestClient) -> None:
    ev = events(client, {"nodeId": "Field:CUST-ACCT-NO"})
    names = [e for e, _ in ev]
    assert names == ["hop", "hop", "hop", "unresolved", "summary", "done"]
    assert [d["hop"] for e, d in ev if e == "hop"] == [1, 2, 3]
    assert ev[0][1]["of"] == 3 and ev[0][1]["nodes"]  # hop 1 arrives first, with content
    summary = ev[4][1]
    assert summary["mode"] == "field" and summary["nodes"] == []  # hops already sent them
    assert summary["counts"]["programsUsing"] == 25 and len(ev[3][1]["unresolved"]) == 2
    streamed = {n["id"] for e, d in ev if e in ("hop", "unresolved") for n in d["nodes"]}
    full = post(client, "/api/field-impact", FIELD)
    assert streamed == {n["id"] for n in full["nodes"]} - {"Field:CUST-ACCT-NO"}


def test_stream_generic(client: TestClient) -> None:
    ev = events(client, {"nodeId": "Program:ACCTUPD", "direction": "down", "maxDepth": 2})
    assert [e for e, _ in ev][-2:] == ["summary", "done"]
    assert [d["hop"] for e, d in ev if e == "hop"] == [1, 2]
    assert ev[-2][1]["mode"] == "generic"


def test_stream_errors(client: TestClient) -> None:
    assert client.get("/api/impact/stream", params={"nodeId": "Bogus:X"}).status_code == 422
    ev = events(client, {"nodeId": "Program:NOPE"})
    assert ev == [("error", {"detail": "That item isn't in the graph."})]


# ------------------------------------------------------------------ search speed fixes
def test_search_short_queries_use_the_name_list(client: TestClient) -> None:
    hits = client.get("/api/search", params={"q": "ac", "limit": 8}).json()
    assert hits and all(h["name"].lower().startswith("ac") for h in hits)


def test_search_dashed_words_match_db2_underscore_names(client: TestClient) -> None:
    ids = [h["id"] for h in client.get("/api/search", params={"q": "CUST-ACCT"}).json()]
    assert ids[0] == "Field:CUST-ACCT-NO"
    assert "Column:CUST_MASTER.cust_acct_no" in ids
