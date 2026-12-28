import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import flow
from app.api import data_flow as api
from scripts import enrich_flow


@pytest.fixture
def snap(tmp_path):
    from parser.analysis import analyze
    from parser.analysis.engine import evaluate

    (tmp_path / "shared.cpy").write_text("01 A PIC X(12).")
    for program, body in {
        "MAIN": """MOVE A TO B. MOVE B TO C. MOVE A TO B. MOVE D TO B. MOVE B TO E.
        IF FLAG MOVE 'NEXT1' TO C END-IF CALL C.
        MOVE 'NEXT1' TO C CALL C.
        PERFORM UNTIL FLAG MOVE D TO E MOVE E TO D END-PERFORM.""",
        "NEXT1": "MOVE A TO B.",
    }.items():
        (tmp_path / (program + ".cbl")).write_text(
            f"PROGRAM-ID. {program}. DATA DIVISION. WORKING-STORAGE SECTION. "
            "COPY SHARED. 01 B PIC X(8). 01 C PIC X(8). 01 D PIC X(8). "
            "01 E PIC X(8). 01 FLAG PIC X. PROCEDURE DIVISION.\n" + body
        )
    report = evaluate(analyze(tmp_path, revision="v"))
    fields = [
        dict(uid="Field:A", line=1, raw="A", scope="SHARED", file="shared.cpy"),
        dict(uid="Field:B", line=1, raw="B", scope="OTHER", file="OTHER.cbl"),
    ]
    return flow.Snapshot(report, flow.mapping(report, fields), ["MAIN", "NEXT1"])


@pytest.fixture
def http(snap):
    app = FastAPI()
    app.include_router(api.router, prefix="/api")
    app.dependency_overrides[api.snapshot] = lambda: snap
    with TestClient(app, base_url="http://test/api/data-flow/") as client:
        yield client


def lookup(http, name):
    return http.get("symbols", params={"q": name, "program": "MAIN"}).json()["items"][0]["id"]


def test_mapping(http, snap):
    choices = http.get("trace", params={"id": "Field:A"}).json()
    assert choices["status"] == "ambiguous"
    assert {x["program"] for x in choices["choices"]} == {"MAIN", "NEXT1"}
    assert len(snap.by_field["Field:A"]) == 2
    assert http.get("symbols", params={"fieldUid": "Field:B"}).json()["total"] == 0
    assert http.get("trace", params={"id": "missing"}).json()["status"] == "unsupported"


def test_trace(http):
    a = lookup(http, "A")
    response = http.get("trace", params={"id": a, "direction": "down"}).json()
    assert {n["name"] for n in response["nodes"]} == {"A", "B", "C"}
    assert len([e for e in response["edges"] if e["source"] == a]) == 2
    assert any(p["status"] == "definition-consistent" for p in response["paths"])
    assert all(e["site"]["evidence"]["file"] == "MAIN.cbl" for e in response["edges"])
    up = http.get("trace", params={"id": lookup(http, "C"), "direction": "up"}).json()
    assert a in {x["id"] for x in up["nodes"]}
    assert http.get("findings").json()["items"][0]["sourceCapacity"] == 12


@pytest.mark.parametrize(
    ("param", "val"), [("depth", 0), ("depth", 6), ("limit", 101), ("direction", "bad")]
)
def test_bounds(http, param, val):
    assert http.get("trace", params={"id": "x", param: val}).status_code == 422


def test_limit_cycle(http):
    d = lookup(http, "D")
    result = http.get("trace", params={"id": d, "depth": 5, "limit": 1, "direction": "down"}).json()
    assert result["truncated"] and len(result["paths"]) == 1
    assert http.get("trace", params={"id": d, "depth": 5}).status_code == 200


def test_calls(http, monkeypatch, snap):
    first, second = snap.report.calls
    rows = [
        dict(
            caller="MAIN",
            evidence=flow.position(first.site),
            verified=False,
            target=None,
            unknownId="Unknown:u",
            confidence="unresolved",
            existingCandidates=["old"],
        ),
        dict(
            caller="MAIN",
            evidence=flow.position(second.site),
            verified=True,
            target="OTHER",
            unknownId="Unknown:v",
            confidence="certain",
            existingCandidates=[],
        ),
    ]

    async def read(_):
        return rows

    monkeypatch.setattr(api.driver, "run_read", read)
    one, two = http.get("calls").json()["items"]
    assert one["status"] == "unresolved" and one["incomplete"]
    assert one["candidates"][0]["value"] == "NEXT1" and one["existingCandidates"] == ["old"]
    assert two["target"] == "NEXT1" and two["expertTarget"] == "OTHER" and two["conflict"]
    assert two["match"] == "expert" and two["assignments"]
    assert http.get("calls?unknownId=Unknown:u").json()["total"] == 1
    assert rows[1]["verified"] and rows[0]["existingCandidates"] == ["old"]
    rows[0]["hint"] = "CALL ANOTHER"
    assert http.get("calls").json()["items"][0]["match"] == "ambiguous"
    rows[0]["hint"] = "CALL C"
    rows.append(rows[0])
    assert http.get("calls").json()["items"][0]["match"] == "ambiguous"


def test_graph_projection(snap):
    a = enrich_flow.rows(snap, [])
    b = enrich_flow.rows(snap, [])
    assert a == b
    variables, edges, calls = a
    assert len({x["symbolId"] for x in variables}) == len(variables)
    assert len({x["edgeId"] for x in edges}) == len(snap.report.flows)
    assert all(n["owner"] == flow.OWNER for n in variables + edges + calls)
    assert json.loads(calls[1]["assignments"])
    assert all(not isinstance(v, dict) for n in variables + edges + calls for v in n.values())


def test_dataset_and_staleness(snap, tmp_path, monkeypatch):
    monkeypatch.setattr(flow, "ARTIFACT", tmp_path / "test.gz")
    monkeypatch.setattr(flow, "revision", lambda: "v")
    data = flow.pack(snap)
    flow.ARTIFACT.write_bytes(data)
    marker = dict(dataset="carddemo", system=flow.SYSTEM, revision="v", checksum=flow.digest(data))
    assert flow.current(marker).summary == snap.summary
    for key in marker:
        assert flow.current({**marker, key: "other"}) is None
    flow.ARTIFACT.write_bytes(b"broken")
    assert flow.current(marker) is None


def test_unsupported_dataset(http):
    http.app.dependency_overrides[api.snapshot] = lambda: None
    for route in ("symbols", "trace?id=x", "calls", "findings", "summary"):
        res = http.get(route)
        assert res.status_code == 200 and not res.json()["available"]
