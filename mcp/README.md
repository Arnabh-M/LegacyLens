# legacylens-mcp

Read-only local [Model Context Protocol (MCP)](https://modelcontextprotocol.io) server for **LegacyLens**.  
It calls the running LegacyLens HTTP API (`LEGACYLENS_API_URL`, default `http://localhost:8000`) over `httpx` and exposes 3 read-only tools over stdio:

1. `get_grounded_context(node_id)` — node metadata, neighbors, and COBOL source snippet/permalink.
2. `get_impact_and_blindspots(field_or_node_id, change_type="length", new_pic=None, max_depth=3)` — blast radius, traffic-light action plan, confidence, and unresolved/blind-spot calls.
3. `check_change_gate(field_or_node_id, change_type="length", new_pic=None)` — Approval Tier (`1`/`2`/`3`), sensitive-data flags, `requiresHumanVerification`, and `agentDirective` instructing agents to **PAUSE** on Tier 3 or unresolved calls.

## Install

```bash
cd mcp
pip install -e .
```

## Client Configuration (Cursor / Claude Desktop / Windsurf)

```json
{
  "mcpServers": {
    "legacylens": {
      "command": "legacylens-mcp",
      "env": {
        "LEGACYLENS_API_URL": "http://localhost:8000"
      }
    }
  }
}
```
