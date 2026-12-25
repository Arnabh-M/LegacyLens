"""Tests for Analyze PR (Item 5): diff parsing, SSRF redirect guard, sample & API."""

from __future__ import annotations

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.impact import pr as pr_impact


def test_parse_unified_diff_extracts_pic_changes() -> None:
    files, changes = pr_impact.parse_unified_diff(pr_impact.CARDDEMO_SAMPLE_DIFF)
    assert files == ["app/cpy/CVACT01Y.cpy"]
    assert len(changes) == 1
    ch = changes[0]
    assert ch.fieldName == "ACCT-ID"
    assert ch.changeType == "length"
    assert ch.oldPic == "PIC 9(11)"
    assert ch.newPic == "9(13)"


def test_parse_unified_diff_handles_type_and_delete() -> None:
    diff = """\
diff --git a/cpy/TEST.cpy b/cpy/TEST.cpy
--- a/cpy/TEST.cpy
+++ b/cpy/TEST.cpy
-           05  AMT-FIELD   PIC 9(07).
+           05  AMT-FIELD   PIC X(07).
-           05  OLD-FLAG    PIC X(01).
"""
    _, changes = pr_impact.parse_unified_diff(diff)
    by_name = {c.fieldName: c for c in changes}
    assert by_name["AMT-FIELD"].changeType == "type"
    assert by_name["OLD-FLAG"].changeType == "delete"


def test_validate_github_url_blocks_non_github_hosts() -> None:
    with pytest.raises(pr_impact.PrAnalysisError) as exc:
        pr_impact._validate_github_url("https://evil.example.com/org/repo/pull/1")
    assert exc.value.status == 422

    with pytest.raises(pr_impact.PrAnalysisError):
        pr_impact._validate_github_url("http://github.com/org/repo/pull/1")


@pytest.mark.asyncio
async def test_fetch_github_diff_validates_redirects(monkeypatch: pytest.MonkeyPatch) -> None:
    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, headers=None):
            if "api.github.com" in url:
                return httpx.Response(
                    302,
                    headers={"location": "https://evil.internal/secret.diff"},
                    request=httpx.Request("GET", url),
                )
            return httpx.Response(200, text="ok", request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "AsyncClient", FakeClient)
    with pytest.raises(pr_impact.PrAnalysisError) as exc:
        await pr_impact.fetch_github_diff("https://github.com/aws-samples/carddemo/pull/1")
    assert exc.value.status == 422
    assert "redirect" in str(exc.value).lower()


def test_sample_and_analyze_pr_against_seeded_db(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    # Ensure it also works in hosted/read-only mode (refinement #2).
    monkeypatch.setattr(get_settings(), "hosted", True)

    sample = client.get("/api/analyze-pr/sample")
    assert sample.status_code == 200, sample.text
    sdata = sample.json()
    assert sdata["diff"]

    res = client.post("/api/analyze-pr", json={"diff": sdata["diff"], "includeInferred": True})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["dryRun"] is True
    assert len(body["impacts"]) >= 1
    assert body["tier"] is not None
    assert "Dry-Run Only" in body["markdownComment"]
