"""Tests for Junk Finder (/api/orphans) and Compliance Audit Log (/api/audit-log)."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.config import get_settings
from app.db import audit


def test_orphans_endpoint_returns_counts_and_items(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setattr(get_settings(), "hosted", True)

    res = client.get("/api/orphans", params={"kind": "all"})
    assert res.status_code == 200, res.text
    body = res.json()
    counts = body["counts"]
    assert counts["total"] == counts["programs"] + counts["fields"] + counts["copybooks"]
    assert counts["programs"] >= 1
    assert counts["fields"] >= 1
    assert len(body["items"]) == counts["total"]

    progs = client.get("/api/orphans", params={"kind": "programs"}).json()
    assert all(i["label"] == "Program" for i in progs["items"])


def test_audit_log_records_events_and_reads_verified_calls(
    client: TestClient, monkeypatch
) -> None:
    monkeypatch.setattr(get_settings(), "hosted", True)
    audit.clear_events()

    # Trigger a read-only analytical event.
    r = client.post("/api/ask/run", json={"intent": "high_risk", "params": {"top": 1}})
    assert r.status_code == 200

    res = client.get("/api/audit-log")
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["summary"]["hosted"] is True
    assert data["summary"]["eventCount"] >= 1
    assert any(e["kind"] == "ask" for e in data["events"])
    assert isinstance(data["verifiedCalls"], list)


def test_record_event_respects_ring_buffer_cap() -> None:
    audit.clear_events()
    for i in range(220):
        audit.record_event("impact", f"Program:P{i}", f"summary {i}")
    assert len(audit._EVENTS) == 200
    assert audit._EVENTS[0].target == "Program:P219"
