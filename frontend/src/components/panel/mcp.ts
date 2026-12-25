// Pure helper to format a grounded MCP context prompt for the selected node (Item 8).

import type { NodeDetail } from "../../api/types";
import { lineRangeLabel } from "./source";

/** Build a ready-to-paste MCP context & tool-call prompt for coding agents (Cursor/Claude). */
export function formatMcpContext(detail: NodeDetail): string {
  const { node } = detail;
  const lines = [
    "### LegacyLens MCP Context",
    `- **Node ID:** \`${node.id}\``,
    `- **Type / Name:** ${node.label} · \`${node.name}\``,
  ];
  if (detail.sourceFile) {
    const range = lineRangeLabel(detail.startLine, detail.endLine);
    lines.push(`- **Source:** \`${detail.sourceFile}\`${range ? ` (${range})` : ""}`);
  }
  if (detail.sourceUrl) {
    lines.push(`- **Permalink:** ${detail.sourceUrl}`);
  }
  lines.push(
    "",
    "Run these read-only `legacylens-mcp` tools before editing:",
    `1. \`get_grounded_context(node_id="${node.id}")\``,
    `2. \`get_impact_and_blindspots(field_or_node_id="${node.id}")\``,
    `3. \`check_change_gate(field_or_node_id="${node.id}")\``,
  );
  return lines.join("\n");
}
