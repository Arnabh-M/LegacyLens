"""Unit tests for legacylens-mcp (mocking httpx responses)."""

from __future__ import annotations

import httpx
import pytest

from legacylens_mcp import server


def _mock_transport(handler):
    return httpx.MockTransport(handler)


def _patch_client(monkeypatch: pytest.MonkeyPatch, handler) -> None:
    orig = httpx.AsyncClient
    monkeypatch.setattr(
        httpx,
        "AsyncClient",
        lambda *a, **kw: orig(*a, transport=_mock_transport(handler), **kw),
    )


@pytest.mark.asyncio
async def test_get_grounded_context_encodes_node_id(monkeypatch: pytest.MonkeyPatch) -> None:
    seen_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        if "/api/node/" in request.url.path:
            return httpx.Response(
                200,
                json={
                    "node": {"id": "Field:CUST-ACCT-NO", "label": "Field", "name": "CUST-ACCT-NO"},
                    "card": None,
                    "relationCounts": [],
                    "source": "05 CUST-ACCT-NO PIC 9(10).",
                    "sourceFile": "cpy/CUSTREC.cpy",
                    "snippetStartLine": 1,
                    "startLine": 2,
                    "endLine": 2,
                    "sourceUrl": None,
                },
            )
        return httpx.Response(200, json={"nodes": [{"id": "Copybook:CUSTREC"}], "edges": []})

    orig = httpx.AsyncClient

    def fake_client(*args, **kwargs):
        kwargs["transport"] = _mock_transport(handler)
        return orig(*args, **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", fake_client)
    out = await server.get_grounded_context("Field:CUST-ACCT-NO")
    assert any("Field%3ACUST-ACCT-NO" in u for u in seen_urls)
    assert out["source"]["sourceFile"] == "cpy/CUSTREC.cpy"
    assert len(out["neighbors"]) == 1


@pytest.mark.asyncio
async def test_tier1_proceed_directive(monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "start": {"id": "Field:LOW", "name": "LOW"},
                "mode": "field",
                "summary": {"text": "1 program"},
                "counts": {"unresolved": 0},
                "unresolved": [],
                "actions": {
                    "mustChange": [],
                    "mustTest": [],
                    "safe": [],
                    "manualAudit": [],
                    "confidencePct": 100,
                    "tier": {
                        "level": 1,
                        "name": "Routine",
                        "approver": "Peer review",
                        "sensitive": [],
                    },
                },
            },
        )

    _patch_client(monkeypatch, handler)

    gate = await server.check_change_gate("LOW", "rename")
    assert gate["requiresHumanVerification"] is False
    assert gate["unresolvedCount"] == 0
    assert gate["manualAuditCount"] == 0
    assert gate["agentDirective"] == server.PROCEED_DIRECTIVE


@pytest.mark.asyncio
async def test_tier3_and_unresolved_pause_directive(monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "start": {"id": "Field:CUST-ACCT-NO", "name": "CUST-ACCT-NO"},
                "mode": "field",
                "summary": {"text": "25 programs"},
                "counts": {"unresolved": 2},
                "unresolved": [{"edgeId": "e1"}, {"edgeId": "e2"}],
                "actions": {
                    "mustChange": [{"id": "Program:ACCTUPD"}],
                    "mustTest": [],
                    "safe": [],
                    "manualAudit": [{"id": "Unknown:1"}, {"id": "Unknown:2"}],
                    "confidencePct": 95,
                    "tier": {
                        "level": 3,
                        "name": "Controlled",
                        "approver": "Change board",
                        "sensitive": ["CUST-ACCT-NO"],
                    },
                },
            },
        )

    _patch_client(monkeypatch, handler)

    impact = await server.get_impact_and_blindspots("Field:CUST-ACCT-NO", "length", new_pic="9(12)")
    assert impact["requiresHumanVerification"] is True
    assert impact["unresolvedCount"] == 2
    assert impact["manualAuditCount"] == 2
    assert "PAUSE" in impact["agentDirective"]

    gate = await server.check_change_gate("Field:CUST-ACCT-NO")
    assert gate["requiresHumanVerification"] is True
    assert gate["sensitive"] == ["CUST-ACCT-NO"]
    assert "PAUSE" in gate["agentDirective"]


@pytest.mark.asyncio
async def test_backend_offline_returns_structured_error(monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    _patch_client(monkeypatch, handler)

    res = await server.check_change_gate("Program:ACCTUPD")
    assert "error" in res
    assert "hint" in res
