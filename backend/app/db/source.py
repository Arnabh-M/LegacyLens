"""Read-only COBOL source snippet & permalink resolver (Item 4).

Safely reads local CardDemo (or mounted) source files when present, returning a bounded
line window with exact 1-indexed line numbers and an optional commit-pinned GitHub URL.
Returns an empty SourceInfo when no local source exists (e.g., synthetic dataset).
"""

from __future__ import annotations

import configparser
import os
import re
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse, urlunparse

from app.db.driver import run_read

ROOT_CANDIDATES = (
    Path("/data-src/raw/carddemo"),
    Path(__file__).resolve().parents[3] / "data" / "raw" / "carddemo",
)
MAX_LINES = 60
CONTEXT_BEFORE = 3


@dataclass(frozen=True)
class SourceInfo:
    source: str | None = None
    sourceFile: str | None = None
    snippetStartLine: int | None = None
    startLine: int | None = None
    endLine: int | None = None
    sourceUrl: str | None = None


def _source_root() -> Path | None:
    env = os.environ.get("SOURCE_ROOT", "").strip()
    if env:
        p = Path(env)
        if p.is_dir():
            return p.resolve()
    for c in ROOT_CANDIDATES:
        if c.is_dir():
            return c.resolve()
    return None


def _safe_file(root: Path, rel_path: str) -> Path | None:
    if not rel_path or rel_path.startswith("/") or "\\" in rel_path:
        return None
    candidate = (root / rel_path).resolve()
    if not candidate.is_relative_to(root) or not candidate.is_file():
        return None
    return candidate


def _normalise_repo_url(raw: str) -> str | None:
    raw = raw.strip()
    if not raw:
        return None
    ssh = re.match(r"^git@([^:]+):(.+?)(?:\.git)?$", raw)
    if ssh:
        return f"https://{ssh.group(1)}/{ssh.group(2)}"
    parsed = urlparse(raw)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return None
    # Strip any embedded userinfo/token from remote URLs.
    netloc = parsed.hostname + (f":{parsed.port}" if parsed.port else "")
    path = parsed.path.removesuffix(".git").rstrip("/")
    return urlunparse((parsed.scheme, netloc, path, "", "", ""))


def _read_git_head(git_dir: Path) -> str:
    head_file = git_dir / "HEAD"
    if not head_file.is_file():
        return "main"
    head = head_file.read_text(encoding="utf-8", errors="replace").strip()
    if head.startswith("ref:"):
        ref_path = head.split(":", 1)[1].strip()
        target = git_dir / ref_path
        if target.is_file():
            return target.read_text(encoding="utf-8", errors="replace").strip() or "main"
        packed = git_dir / "packed-refs"
        if packed.is_file():
            for line in packed.read_text(encoding="utf-8", errors="replace").splitlines():
                if not line.startswith("#") and line.endswith(f" {ref_path}"):
                    return line.split(" ", 1)[0].strip()
        return ref_path.rsplit("/", 1)[-1] or "main"
    return head or "main"


def _repo_base_and_ref(root: Path) -> tuple[str, str] | None:
    env_url = _normalise_repo_url(os.environ.get("SOURCE_REPO_URL", ""))
    if env_url:
        ref = os.environ.get("SOURCE_REPO_REF", "main").strip() or "main"
        return env_url, ref
    git_dir = root / ".git"
    cfg_path = git_dir / "config"
    if not cfg_path.is_file():
        return None
    cp = configparser.ConfigParser()
    try:
        cp.read(cfg_path, encoding="utf-8")
        raw = cp.get('remote "origin"', "url", fallback="").strip()
    except (OSError, configparser.Error):
        return None
    base = _normalise_repo_url(raw)
    if not base:
        return None
    return base, _read_git_head(git_dir)


def _build_url(
    root: Path, rel_path: str, start: int | None, end: int | None
) -> str | None:
    repo = _repo_base_and_ref(root)
    if not repo:
        return None
    base, ref = repo
    url = f"{base}/blob/{ref}/{rel_path.lstrip('/')}"
    if start is not None and start >= 1:
        if end is not None and end > start:
            return f"{url}#L{start}-L{end}"
        return f"{url}#L{start}"
    return url


def _slice_lines(
    lines: list[str], start: int | None, end: int | None
) -> tuple[str, int, int | None, int | None]:
    total = len(lines)
    if total == 0:
        return "", 1, start, end
    if start is None or start < 1:
        win_start = 1
        win_end = min(total, MAX_LINES)
        return "\n".join(lines[win_start - 1:win_end]), win_start, None, None

    target_start = min(start, total)
    target_end = min(max(target_start, end or target_start), total)
    win_start = max(1, target_start - CONTEXT_BEFORE)
    win_end = min(total, max(win_start + MAX_LINES - 1, target_end))
    # Cap window to MAX_LINES if a paragraph is very long.
    win_end = min(win_end, win_start + MAX_LINES - 1)
    return "\n".join(lines[win_start - 1:win_end]), win_start, target_start, target_end


def _find_field_line(lines: list[str], field_name: str) -> int | None:
    if not field_name:
        return None
    pat = re.compile(rf"\b{re.escape(field_name)}\b", re.IGNORECASE)
    for idx, line in enumerate(lines, start=1):
        if pat.search(line):
            return idx
    return None


async def _parent_file(label: str, uid: str, props: dict) -> str | None:
    if isinstance(props.get("file"), str) and props["file"].strip():
        return props["file"].strip()
    if label == "Paragraph":
        rows = await run_read(
            "MATCH (p:Program)-[:CONTAINS]->(:Paragraph {uid: $uid}) "
            "RETURN p.file AS file LIMIT 1",
            {"uid": uid},
        )
        return rows[0]["file"] if rows and rows[0].get("file") else None
    if label == "Field":
        rows = await run_read(
            "MATCH (c:Copybook)-[:DEFINES]->(:Field {uid: $uid}) "
            "RETURN c.file AS file LIMIT 1",
            {"uid": uid},
        )
        return rows[0]["file"] if rows and rows[0].get("file") else None
    return None


async def resolve_source(label: str, uid: str, props: dict, root: Path | None = None) -> SourceInfo:
    """Resolve source snippet and metadata for a node, or return empty SourceInfo."""
    base_root = root if root is not None else _source_root()
    rel_file = await _parent_file(label, uid, props) if base_root else None

    if base_root and rel_file:
        path = _safe_file(base_root, rel_file)
        if path is not None:
            text = path.read_text(encoding="utf-8", errors="replace")
            lines = text.splitlines()
            start = int(props["startLine"]) if isinstance(props.get("startLine"), int) else None
            end = int(props["endLine"]) if isinstance(props.get("endLine"), int) else None
            if label == "Field" and start is None:
                hit = _find_field_line(lines, str(props.get("name", "")))
                if hit is not None:
                    start, end = hit, hit
            snippet, snip_start, hl_start, hl_end = _slice_lines(lines, start, end)
            return SourceInfo(
                source=snippet,
                sourceFile=rel_file,
                snippetStartLine=snip_start,
                startLine=hl_start,
                endLine=hl_end,
                sourceUrl=_build_url(base_root, rel_file, hl_start, hl_end),
            )

    if label == "BusinessRule" and isinstance(props.get("snippet"), str) and props["snippet"]:
        return SourceInfo(source=props["snippet"])

    return SourceInfo()
