import { describe, expect, it } from "vitest";

import type { AuditLogResponse, OrphansResponse } from "../../api/types";
import { auditLogMarkdown, filterOrphans, orphansMarkdown, useAuditDialog } from "./audit";

const at = new Date("2026-12-25T13:00:00Z");

const sampleOrphans: OrphansResponse = {
  kind: "all",
  counts: { programs: 1, fields: 1, copybooks: 1, total: 3 },
  items: [
    { id: "Program:DEAD01", name: "DEAD01", label: "Program", domain: "COMMON", copybook: null, file: "DEAD01.cbl", loc: 50, riskScore: 10, mayBeDynamic: false, note: "No caller, job or transaction" },
    { id: "Field:UNUSED-F", name: "UNUSED-F", label: "Field", domain: null, copybook: "CUSTREC", file: null, loc: null, riskScore: null, mayBeDynamic: false, note: "Defined in CUSTREC, used by no paragraph" },
    { id: "Copybook:OLDCPY", name: "OLDCPY", label: "Copybook", domain: "COMMON", copybook: null, file: "OLDCPY.cpy", loc: null, riskScore: null, mayBeDynamic: false, note: "Included by no program" },
  ],
};

const sampleAudit: AuditLogResponse = {
  verifiedCalls: [
    { source: "ACCTUPD", target: "ACCTVAL", hint: "CALL WS-PGM", evidence: "ACCTUPD.cbl:778", expert: "Ada", reason: "Verified from JCL", verifiedAt: "2026-12-25T12:00:00+00:00" },
  ],
  events: [
    { id: "e1", timestamp: "2026-12-25T12:05:00+00:00", kind: "field_impact", target: "Field:CUST-ACCT-NO", summary: "25 programs", tier: "Tier 3", status: "ok" },
  ],
  summary: { verifiedCount: 1, eventCount: 1, hosted: false },
};

describe("Junk Finder & Audit Log helpers", () => {
  it("filters orphans by kind and search query", () => {
    expect(filterOrphans(sampleOrphans.items, "all", "")).toHaveLength(3);
    expect(filterOrphans(sampleOrphans.items, "programs", "").map((i) => i.name)).toEqual(["DEAD01"]);
    expect(filterOrphans(sampleOrphans.items, "all", "unused").map((i) => i.name)).toEqual(["UNUSED-F"]);
  });

  it("formats Junk Finder and Audit Log Markdown reports", () => {
    const md1 = orphansMarkdown(sampleOrphans, at);
    expect(md1).toContain("# LegacyLens Junk Finder Report");
    expect(md1).toContain("`DEAD01`");
    expect(md1).toContain("`OLDCPY`");

    const md2 = auditLogMarkdown(sampleAudit, at);
    expect(md2).toContain("# LegacyLens Compliance & Audit Log");
    expect(md2).toContain("`ACCTUPD`");
    expect(md2).toContain("`Field:CUST-ACCT-NO`");
  });

  it("switches tabs and opens/closes cleanly via useAuditDialog", () => {
    useAuditDialog.getState().openTo("audit");
    expect(useAuditDialog.getState().open).toBe(true);
    expect(useAuditDialog.getState().tab).toBe("audit");
    useAuditDialog.getState().close();
    expect(useAuditDialog.getState().open).toBe(false);
  });
});
