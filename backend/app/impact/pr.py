"""Dry-run PR diff analyzer (Item 5).

Parses unified diffs (pasted or fetched read-only from GitHub) for COBOL copybook/field PIC
changes, matches them against Neo4j, runs the existing 3-hop field impact + ActionPlan +
ApprovalTier pipeline, and formats a GitHub-style Markdown audit comment.
Strictly read-only on Neo4j and strictly dry-run (never posts to GitHub).
"""

from __future__ import annotations

import re
from urllib.parse import urlparse

import httpx

from app.config import get_settings
from app.db.driver import run_read
from app.impact import field as field_impact
from app.models.impact import ActionPlan, ApprovalTier, ChangeType
from app.models.pr import (
    AnalyzePrRequest,
    AnalyzePrResult,
    ParsedFieldChange,
    PrFieldImpact,
    SamplePrResponse,
)

ALLOWED_GITHUB_HOSTS = {
    "github.com",
    "api.github.com",
    "patch-diff.githubusercontent.com",
    "raw.githubusercontent.com",
}
MAX_DIFF_BYTES = 1_000_000
MAX_REDIRECTS = 4
MAX_FIELDS = 8

_DIFF_FILE_RE = re.compile(r"^\+\+\+\s+(?:b/)?(.+)$")
_FIELD_PIC_RE = re.compile(
    r"^\s*\d{2}\s+([A-Z0-9][A-Z0-9_-]*)\b.*?\bPIC(?:TURE)?\s+(?:IS\s+)?([^\s.]+)",
    re.IGNORECASE,
)
_PR_URL_RE = re.compile(r"^/([^/]+)/([^/]+)/pull/(\d+)(?:/.*)?$")

CARDDEMO_SAMPLE_DIFF = """\
diff --git a/app/cpy/CVACT01Y.cpy b/app/cpy/CVACT01Y.cpy
index 3a41c20..9f812b1 100644
--- a/app/cpy/CVACT01Y.cpy
+++ b/app/cpy/CVACT01Y.cpy
@@ -18,7 +18,7 @@
        01  ACCOUNT-RECORD.
-           05  ACCT-ID                           PIC 9(11).
+           05  ACCT-ID                           PIC 9(13).
            05  ACCT-ACTIVE-STATUS                PIC X(01).
            05  ACCT-CURR-BAL                     PIC S9(10)V99.
"""

SYNTHETIC_SAMPLE_DIFF = """\
diff --git a/cpy/CUSTREC.cpy b/cpy/CUSTREC.cpy
index 1122334..5566778 100644
--- a/cpy/CUSTREC.cpy
+++ b/cpy/CUSTREC.cpy
@@ -4,7 +4,7 @@
        01  CUST-RECORD.
-           05  CUST-ACCT-NO                      PIC 9(10).
+           05  CUST-ACCT-NO                      PIC 9(12).
            05  CUST-NAME                         PIC X(30).
            05  CUST-STATUS                       PIC X(01).
"""


class PrAnalysisError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


def _validate_github_url(raw_url: str) -> tuple[str, dict[str, str]]:
    parsed = urlparse(raw_url.strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or host not in ALLOWED_GITHUB_HOSTS:
        raise PrAnalysisError(
            422,
            "Only HTTPS URLs on github.com, api.github.com, "
            "patch-diff.githubusercontent.com, or raw.githubusercontent.com are allowed.",
        )
    headers: dict[str, str] = {"User-Agent": "LegacyLens-DryRun/1.0"}
    token = get_settings().github_token.strip()
    if host == "github.com":
        m = _PR_URL_RE.match(parsed.path)
        if m:
            owner, repo, num = m.groups()
            api_url = f"https://api.github.com/repos/{owner}/{repo}/pulls/{num}"
            headers["Accept"] = "application/vnd.github.v3.diff"
            if token:
                headers["Authorization"] = f"Bearer {token}"
            return api_url, headers
    if host == "api.github.com":
        headers["Accept"] = "application/vnd.github.v3.diff"
        if token:
            headers["Authorization"] = f"Bearer {token}"
    return parsed.geturl(), headers


async def fetch_github_diff(pr_url: str) -> str:
    """Fetch a GitHub PR diff read-only, validating every redirect hop against the allowlist."""
    url, headers = _validate_github_url(pr_url)
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
            for _ in range(MAX_REDIRECTS + 1):
                resp = await client.get(url, headers=headers)
                if resp.is_redirect:
                    loc = resp.headers.get("location", "")
                    if not loc:
                        break
                    next_url = str(resp.url.join(loc))
                    next_parsed = urlparse(next_url)
                    next_host = (next_parsed.hostname or "").lower()
                    if next_parsed.scheme != "https" or next_host not in ALLOWED_GITHUB_HOSTS:
                        raise PrAnalysisError(422, "Blocked redirect to non-GitHub host.")
                    url = next_url
                    # Never forward Authorization to non-API GitHub hosts on redirect.
                    if next_host != "api.github.com":
                        headers = {k: v for k, v in headers.items() if k != "Authorization"}
                    continue
                if resp.status_code in (401, 403, 404):
                    raise PrAnalysisError(
                        502,
                        f"GitHub returned {resp.status_code} for that PR/diff. For private repos "
                        "set GITHUB_TOKEN, or paste the raw diff / Load Sample PR.",
                    )
                if resp.status_code >= 400:
                    raise PrAnalysisError(502, f"GitHub returned HTTP {resp.status_code}.")
                if len(resp.content) > MAX_DIFF_BYTES:
                    raise PrAnalysisError(422, "Diff exceeds the 1 MB analysis limit.")
                return resp.text
            raise PrAnalysisError(502, "Too many redirects while fetching GitHub diff.")
    except httpx.HTTPError as exc:
        raise PrAnalysisError(
            502,
            f"Could not reach GitHub ({type(exc).__name__}). "
            "Paste the raw diff or click Load Sample PR for offline mode.",
        ) from exc


def parse_unified_diff(diff_text: str) -> tuple[list[str], list[ParsedFieldChange]]:
    """Extract changed files and COBOL field PIC/rename/delete changes from a unified diff."""
    files: list[str] = []
    seen_files: set[str] = set()
    current_file = "unknown.cpy"
    removed: dict[tuple[str, str], str] = {}
    added: dict[tuple[str, str], str] = {}
    ordered_keys: list[tuple[str, str]] = []

    for raw in diff_text.splitlines():
        if raw.startswith("+++ "):
            m = _DIFF_FILE_RE.match(raw)
            if m and m.group(1) != "/dev/null":
                current_file = m.group(1).strip()
                if current_file not in seen_files:
                    seen_files.add(current_file)
                    files.append(current_file)
            continue
        if raw.startswith("--- ") or raw.startswith("@@"):
            continue
        if raw.startswith("-") and not raw.startswith("---"):
            m = _FIELD_PIC_RE.match(raw[1:])
            if m:
                key = (current_file, m.group(1).upper())
                removed[key] = m.group(2).upper()
                if key not in ordered_keys:
                    ordered_keys.append(key)
        elif raw.startswith("+") and not raw.startswith("+++"):
            m = _FIELD_PIC_RE.match(raw[1:])
            if m:
                key = (current_file, m.group(1).upper())
                added[key] = m.group(2).upper()
                if key not in ordered_keys:
                    ordered_keys.append(key)

    changes: list[ParsedFieldChange] = []
    for fpath, fname in ordered_keys:
        old_pic = removed.get((fpath, fname))
        new_pic = added.get((fpath, fname))
        if old_pic and new_pic:
            if old_pic == new_pic:
                continue
            ctype: ChangeType = "length" if _pic_shape(old_pic) == _pic_shape(new_pic) else "type"
            changes.append(ParsedFieldChange(
                file=fpath, fieldName=fname, changeType=ctype,
                oldPic=f"PIC {old_pic}", newPic=new_pic,
            ))
        elif old_pic and not new_pic:
            changes.append(ParsedFieldChange(
                file=fpath, fieldName=fname, changeType="delete", oldPic=f"PIC {old_pic}",
            ))
        elif new_pic and not old_pic:
            changes.append(ParsedFieldChange(
                file=fpath, fieldName=fname, changeType="length", newPic=new_pic,
            ))
    return files, changes[:MAX_FIELDS]


def _pic_shape(pic: str) -> str:
    return re.sub(r"\(\d+\)", "(N)", pic.upper())


async def sample_pr() -> SamplePrResponse:
    """Return a cached CardDemo sample diff when ACCT-ID is in Neo4j, else synthetic fallback."""
    rows = await run_read("MATCH (f:Field {name: 'ACCT-ID'}) RETURN f.uid AS uid LIMIT 1")
    if rows:
        return SamplePrResponse(
            dataset="carddemo",
            title="CardDemo: Expand ACCT-ID from PIC 9(11) to PIC 9(13) in CVACT01Y.cpy",
            diff=CARDDEMO_SAMPLE_DIFF,
        )
    return SamplePrResponse(
        dataset="synthetic",
        title="Demo Bank: Expand CUST-ACCT-NO from PIC 9(10) to PIC 9(12) in CUSTREC.cpy",
        diff=SYNTHETIC_SAMPLE_DIFF,
    )


def _format_markdown(
    files: list[str],
    changes: list[ParsedFieldChange],
    impacts: list[PrFieldImpact],
    tier: ApprovalTier | None,
    notes: list[str],
) -> str:
    lines = [
        "## LegacyLens PR Impact Audit (Dry-Run Only)",
        "",
        f"- **Files in diff:** {', '.join(f'`{f}`' for f in files) if files else 'none'}",
    ]
    if tier:
        lines.append(f"- **Approval tier:** Tier {tier.level} · {tier.approver} ({tier.name})")
        for reason in tier.reasons:
            lines.append(f"  - {reason}")
        if tier.sensitive:
            lines.append(f"  - **Sensitive data:** {', '.join(f'`{s}`' for s in tier.sensitive)}")
    if impacts:
        lines.extend(["", "### Field Blast Radius"])
        for imp in impacts:
            pic_note = (
                f"`{imp.oldPic}` → `PIC {imp.newPic}`"
                if imp.oldPic and imp.newPic
                else imp.changeType
            )
            lines.append(f"- **`{imp.fieldName}`** ({pic_note}): {imp.summaryText}")
            plan = imp.actions
            if plan:
                lines.append(
                    f"  - Must change: **{len(plan.mustChange)}** · "
                    f"Must test: **{len(plan.mustTest)}** · "
                    f"Safe: **{len(plan.safe)}** · "
                    f"Manual audit: **{len(plan.manualAudit)}** "
                    f"({plan.confidencePct}% certain)"
                )
    else:
        lines.extend(["", "No tracked copybook fields in Neo4j matched the parsed diff."])
    if notes:
        lines.extend(["", "### Notes", *[f"- {n}" for n in notes]])
    return "\n".join(lines)


async def analyze_pr(req: AnalyzePrRequest) -> AnalyzePrResult:
    diff_text = (req.diff or "").strip()
    source: str = "diff"
    if req.prUrl and req.prUrl.strip():
        diff_text = await fetch_github_diff(req.prUrl.strip())
        source = "github_url"
    if not diff_text:
        raise PrAnalysisError(422, "Provide diff text or a GitHub PR URL (or Load Sample PR).")

    files, changes = parse_unified_diff(diff_text)
    names = sorted({c.fieldName for c in changes})
    matched_map: dict[str, str] = {}
    if names:
        rows = await run_read(
            "MATCH (f:Field) WHERE f.name IN $names RETURN f.name AS name, f.uid AS uid",
            {"names": names},
        )
        matched_map = {r["name"]: r["uid"] for r in rows}

    impacts: list[PrFieldImpact] = []
    highest_tier: ApprovalTier | None = None
    notes: list[str] = []

    for ch in changes:
        uid = matched_map.get(ch.fieldName)
        if not uid:
            notes.append(
                f"Field `{ch.fieldName}` ({ch.file}) was not found in the active Neo4j graph."
            )
            continue
        ch.matched = True
        ch.fieldUid = uid
        res = await field_impact.run(
            node_id=uid, change=ch.changeType, new_pic=ch.newPic,
            include_inferred=req.includeInferred, max_depth=3,
        )
        plan: ActionPlan | None = res.actions
        if plan and plan.tier and (highest_tier is None or plan.tier.level > highest_tier.level):
            highest_tier = plan.tier
        impacts.append(PrFieldImpact(
            fieldUid=uid,
            fieldName=ch.fieldName,
            changeType=ch.changeType,
            oldPic=ch.oldPic,
            newPic=ch.newPic,
            counts=res.counts,
            actions=plan,
            summaryText=res.summary.text,
        ))

    if not changes:
        notes.append("No COBOL field PIC changes were detected in the diff.")

    md = _format_markdown(files, changes, impacts, highest_tier, notes)
    return AnalyzePrResult(
        dryRun=True,
        source=source,  # type: ignore[arg-type]
        prUrl=req.prUrl.strip() if req.prUrl else None,
        filesChanged=files,
        parsedChanges=changes,
        impacts=impacts,
        tier=highest_tier,
        markdownComment=md,
        notes=notes,
    )
