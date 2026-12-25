"""Read-only FastMCP stdio server exposing LegacyLens context, impact, and gate tools."""

from __future__ import annotations

from typing import Any
from urllib.parse import quote

try:
    from mcp.server.mcpserver import MCPServer
except ImportError:  # pragma: no cover - mcp 1.x fallback
    from mcp.server.fastmcp import FastMCP as MCPServer  # type: ignore[no-redef]

from legacylens_mcp.client import BackendError, request_json

mcp = MCPServer("legacylens-mcp")

PAUSE_DIRECTIVE = (
    "PAUSE: Approval Tier 3 (Controlled) or unresolved/blind-spot calls detected. "
    "Stop and request human verification before generating or applying code changes."
)
PROCEED_DIRECTIVE = (
    "PROCEED WITH STANDARD REVIEW: No Tier 3 controls or unresolved dynamic calls detected. "
    "Follow the traffic-light action plan (Must change / Must test) and verify tests."
)


def _offline_error(exc: BackendError) -> dict[str, Any]:
    return {
        "error": str(exc),
        "status": exc.status,
        "hint": (
            "Ensure the LegacyLens backend is running (e.g. `make up` and `make seed`) "
            "and LEGACYLENS_API_URL points to it."
        ),
    }


def _evaluate_gate(
    tier: dict[str, Any] | None,
    unresolved_count: int,
    manual_audit_count: int,
) -> tuple[bool, str]:
    level = int(tier.get("level", 1)) if isinstance(tier, dict) else 1
    requires_human = level >= 3 or unresolved_count > 0 or manual_audit_count > 0
    return requires_human, (PAUSE_DIRECTIVE if requires_human else PROCEED_DIRECTIVE)


async def _run_impact(
    field_or_node_id: str,
    change_type: str,
    new_pic: str | None,
    max_depth: int,
) -> dict[str, Any]:
    target = field_or_node_id.strip()
    is_field = target.startswith("Field:") or ":" not in target
    if is_field:
        body: dict[str, Any] = {
            "changeType": change_type,
            "includeInferred": True,
            "maxDepth": max(1, min(max_depth, 5)),
        }
        if target.startswith("Field:"):
            body["nodeId"] = target
        else:
            body["fieldName"] = target
        if new_pic:
            body["newPic"] = new_pic
        return await request_json("POST", "/api/field-impact", json_body=body, timeout_s=25.0)

    body = {
        "nodeId": target,
        "direction": "both",
        "maxDepth": max(1, min(max_depth, 5)),
        "includeInferred": True,
        "limit": 150,
    }
    return await request_json("POST", "/api/impact", json_body=body, timeout_s=25.0)


@mcp.tool()
async def get_grounded_context(node_id: str) -> dict[str, Any]:
    """Fetch grounded node details, neighbors, source snippet, and provenance (read-only)."""
    enc = quote(node_id.strip(), safe="")
    try:
        detail = await request_json("GET", f"/api/node/{enc}")
        neighbors = await request_json(
            "GET", f"/api/neighbors/{enc}", params={"direction": "both", "limit": 50}
        )
    except BackendError as exc:
        return _offline_error(exc)

    return {
        "node": detail.get("node"),
        "card": detail.get("card"),
        "relationCounts": detail.get("relationCounts", []),
        "source": {
            "snippet": detail.get("source"),
            "sourceFile": detail.get("sourceFile"),
            "snippetStartLine": detail.get("snippetStartLine"),
            "startLine": detail.get("startLine"),
            "endLine": detail.get("endLine"),
            "sourceUrl": detail.get("sourceUrl"),
        },
        "neighbors": neighbors.get("nodes", []),
        "edges": neighbors.get("edges", []),
    }


@mcp.tool()
async def get_impact_and_blindspots(
    field_or_node_id: str,
    change_type: str = "length",
    new_pic: str | None = None,
    max_depth: int = 3,
) -> dict[str, Any]:
    """Fetch blast radius, traffic-light action buckets, confidence, and blind spots."""
    try:
        res = await _run_impact(field_or_node_id, change_type, new_pic, max_depth)
    except BackendError as exc:
        return _offline_error(exc)

    actions = res.get("actions") or {}
    tier = actions.get("tier")
    unresolved = res.get("unresolved") or []
    manual_audit = actions.get("manualAudit") or []
    unresolved_count = len(unresolved)
    manual_audit_count = len(manual_audit)
    requires_human, directive = _evaluate_gate(tier, unresolved_count, manual_audit_count)

    return {
        "start": res.get("start"),
        "mode": res.get("mode"),
        "summary": res.get("summary"),
        "counts": res.get("counts"),
        "actions": {
            "mustChange": actions.get("mustChange", []),
            "mustTest": actions.get("mustTest", []),
            "safe": actions.get("safe", []),
            "manualAudit": manual_audit,
        },
        "confidencePct": actions.get("confidencePct"),
        "unresolved": unresolved,
        "unresolvedCount": unresolved_count,
        "manualAuditCount": manual_audit_count,
        "tier": tier,
        "requiresHumanVerification": requires_human,
        "agentDirective": directive,
    }


@mcp.tool()
async def check_change_gate(
    field_or_node_id: str,
    change_type: str = "length",
    new_pic: str | None = None,
) -> dict[str, Any]:
    """Return the Approval Tier, sensitive-data flags, and human-verification gate directive."""
    try:
        res = await _run_impact(field_or_node_id, change_type, new_pic, max_depth=3)
    except BackendError as exc:
        return _offline_error(exc)

    actions = res.get("actions") or {}
    tier = actions.get("tier")
    unresolved = res.get("unresolved") or []
    manual_audit = actions.get("manualAudit") or []
    unresolved_count = len(unresolved)
    manual_audit_count = len(manual_audit)
    requires_human, directive = _evaluate_gate(tier, unresolved_count, manual_audit_count)

    return {
        "start": res.get("start"),
        "tier": tier,
        "sensitive": (tier or {}).get("sensitive", []),
        "unresolvedCount": unresolved_count,
        "manualAuditCount": manual_audit_count,
        "requiresHumanVerification": requires_human,
        "agentDirective": directive,
    }


def main() -> None:
    mcp.run(transport="stdio")


if __name__ == "__main__":
    main()
