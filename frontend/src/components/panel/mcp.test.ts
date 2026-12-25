import { describe, expect, it } from "vitest";

import type { NodeDetail } from "../../api/types";
import { formatMcpContext } from "./mcp";

const baseDetail: NodeDetail = {
  node: { id: "Field:CUST-ACCT-NO", label: "Field", name: "CUST-ACCT-NO", props: {} },
  card: null,
  relationCounts: [],
  source: null,
  queryMs: 4,
};

describe("formatMcpContext", () => {
  it("formats node identity and all 3 read-only MCP tool calls", () => {
    const text = formatMcpContext(baseDetail);
    expect(text).toContain("`Field:CUST-ACCT-NO`");
    expect(text).toContain('get_grounded_context(node_id="Field:CUST-ACCT-NO")');
    expect(text).toContain('get_impact_and_blindspots(field_or_node_id="Field:CUST-ACCT-NO")');
    expect(text).toContain('check_change_gate(field_or_node_id="Field:CUST-ACCT-NO")');
    expect(text).not.toContain("**Source:**");
  });

  it("includes source file, line range, and permalink when available", () => {
    const text = formatMcpContext({
      ...baseDetail,
      source: "05 CUST-ACCT-NO PIC 9(10).",
      sourceFile: "app/cpy/CUSTREC.cpy",
      startLine: 12,
      endLine: 14,
      sourceUrl: "https://github.com/org/repo/blob/abc/app/cpy/CUSTREC.cpy#L12-L14",
    });
    expect(text).toContain("- **Source:** `app/cpy/CUSTREC.cpy` (lines 12–14)");
    expect(text).toContain("- **Permalink:** https://github.com/org/repo/blob/abc/app/cpy/CUSTREC.cpy#L12-L14");
  });
});
