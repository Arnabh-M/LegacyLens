"""Unit tests for the COBOL source snippet & permalink resolver (Item 4)."""

from __future__ import annotations

from pathlib import Path

import pytest

from app.db import source


def _make_repo(tmp_path: Path) -> Path:
    cbl = tmp_path / "app" / "cbl"
    cpy = tmp_path / "app" / "cpy"
    cbl.mkdir(parents=True)
    cpy.mkdir(parents=True)
    lines = [f"       LINE-{i:03d}" for i in range(1, 81)]
    (cbl / "CBACT01C.cbl").write_text("\n".join(lines), encoding="utf-8")
    (cpy / "CUSTREC.cpy").write_text(
        "       01  CUST-RECORD.\n"
        "           05  CUST-ACCT-NO    PIC 9(10).\n"
        "           05  CUST-NAME       PIC X(30).\n",
        encoding="utf-8",
    )
    return tmp_path


@pytest.mark.asyncio
async def test_program_slice_and_missing_remote_omits_url(tmp_path: Path) -> None:
    root = _make_repo(tmp_path)
    info = await source.resolve_source(
        "Program", "Program:CBACT01C",
        {"name": "CBACT01C", "file": "app/cbl/CBACT01C.cbl"},
        root=root,
    )
    assert info.source is not None
    assert info.sourceFile == "app/cbl/CBACT01C.cbl"
    assert info.snippetStartLine == 1
    assert info.startLine is None and info.endLine is None
    assert len(info.source.splitlines()) == source.MAX_LINES
    assert info.sourceUrl is None


@pytest.mark.asyncio
async def test_paragraph_window_preserves_exact_line_numbers(tmp_path: Path) -> None:
    root = _make_repo(tmp_path)
    info = await source.resolve_source(
        "Paragraph", "Paragraph:CBACT01C.MAIN",
        {"name": "MAIN", "file": "app/cbl/CBACT01C.cbl", "startLine": 25, "endLine": 30},
        root=root,
    )
    assert info.snippetStartLine == 22
    assert info.startLine == 25
    assert info.endLine == 30
    assert info.source is not None
    assert info.source.splitlines()[0].endswith("LINE-022")
    assert info.source.splitlines()[3].endswith("LINE-025")


@pytest.mark.asyncio
async def test_field_scans_copybook_for_definition_line(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = _make_repo(tmp_path)

    async def fake_run_read(*_args, **_kwargs):
        return [{"file": "app/cpy/CUSTREC.cpy"}]

    monkeypatch.setattr(source, "run_read", fake_run_read)
    info = await source.resolve_source(
        "Field", "Field:CUST-ACCT-NO", {"name": "CUST-ACCT-NO"}, root=root
    )
    assert info.sourceFile == "app/cpy/CUSTREC.cpy"
    assert info.snippetStartLine == 1
    assert info.startLine == 2
    assert info.endLine == 2
    assert "CUST-ACCT-NO" in (info.source or "")


@pytest.mark.asyncio
async def test_path_traversal_is_rejected(tmp_path: Path) -> None:
    root = _make_repo(tmp_path)
    assert await source.resolve_source(
        "Program", "Program:BAD", {"file": "../../etc/passwd"}, root=root
    ) == source.SourceInfo()
    assert await source.resolve_source(
        "Program", "Program:ABS", {"file": "/etc/passwd"}, root=root
    ) == source.SourceInfo()


@pytest.mark.asyncio
async def test_business_rule_snippet_fallback(tmp_path: Path) -> None:
    info = await source.resolve_source(
        "BusinessRule", "BusinessRule:BR-1", {"snippet": "IF ACCT-BAL < 0"}, root=tmp_path
    )
    assert info == source.SourceInfo(source="IF ACCT-BAL < 0")


def test_normalise_repo_url_strips_tokens_and_converts_ssh() -> None:
    assert source._normalise_repo_url("git@github.com:org/repo.git") == "https://github.com/org/repo"
    assert (
        source._normalise_repo_url("https://user:secret_tok@github.com/org/repo.git")
        == "https://github.com/org/repo"
    )
    assert source._normalise_repo_url("file:///local/repo") is None


@pytest.mark.asyncio
async def test_git_remote_builds_commit_pinned_url(tmp_path: Path) -> None:
    root = _make_repo(tmp_path)
    sha = "0123456789abcdef0123456789abcdef01234567"
    git_dir = root / ".git"
    (git_dir / "refs" / "heads").mkdir(parents=True)
    (git_dir / "HEAD").write_text("ref: refs/heads/main\n", encoding="utf-8")
    (git_dir / "refs" / "heads" / "main").write_text(f"{sha}\n", encoding="utf-8")
    (git_dir / "config").write_text(
        '[remote "origin"]\n\turl = git@github.com:aws-samples/carddemo.git\n',
        encoding="utf-8",
    )
    info = await source.resolve_source(
        "Paragraph", "Paragraph:CBACT01C.P",
        {"name": "P", "file": "app/cbl/CBACT01C.cbl", "startLine": 10, "endLine": 12},
        root=root,
    )
    assert info.sourceUrl == f"https://github.com/aws-samples/carddemo/blob/{sha}/app/cbl/CBACT01C.cbl#L10-L12"
