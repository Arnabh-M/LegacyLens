import { describe, expect, it } from "vitest";

import type { AnalyzePrResult, PrFieldImpact } from "../../api/types";
import { aggregatePrBuckets, usePrDialog } from "./pr";

const dummyResult: AnalyzePrResult = {
  dryRun: true,
  source: "diff",
  prUrl: null,
  filesChanged: ["app/cpy/CVACT01Y.cpy"],
  parsedChanges: [],
  impacts: [],
  tier: null,
  markdownComment: "## LegacyLens PR Impact Audit (Dry-Run Only)",
  notes: [],
};

describe("Analyze PR helpers", () => {
  it("aggregates traffic-light bucket counts across matched field impacts", () => {
    const item = (id: string) => ({ id, name: id, label: "Program", reason: "r", evidence: [], confidence: "certain" as const, riskScore: 10 });
    const impacts: PrFieldImpact[] = [
      {
        fieldUid: "Field:A", fieldName: "A", changeType: "length", oldPic: "PIC 9(10)", newPic: "9(12)",
        summaryText: "1 program",
        counts: { programsUsing: 1, programsIncludeOnly: 0, programsViaTables: 0, tables: 0, columns: 0, rules: 0, jobs: 0, transactions: 0, unresolved: 1, hiddenInferred: 0 },
        actions: {
          basis: "field", mustChange: [item("P1")], mustTest: [item("P2"), item("P3")],
          safe: [], manualAudit: [item("U1")], rules: {}, certainLinks: 2, totalLinks: 3, confidencePct: 66,
        },
      },
    ];
    expect(aggregatePrBuckets(impacts)).toEqual({
      must_change: 1, must_test: 2, safe: 0, manual_audit: 1,
    });
  });

  it("resets diff, url, result, error, and copied when closed/reopened or edited", () => {
    const s = usePrDialog.getState();
    s.setOpen(true);
    s.setPrUrl("https://github.com/org/repo/pull/1");
    s.setResult(dummyResult);
    s.setError("some error");
    s.setCopied(true);

    // Editing diff clears previous result/error/copied
    usePrDialog.getState().setDiff("diff --git a/x b/x");
    expect(usePrDialog.getState().result).toBeNull();
    expect(usePrDialog.getState().error).toBeNull();
    expect(usePrDialog.getState().copied).toBe(false);

    // Load sample populates diff and clears previous result/url
    usePrDialog.getState().setResult(dummyResult);
    usePrDialog.getState().loadSampleText("sample-diff", "Sample Title");
    expect(usePrDialog.getState().diff).toBe("sample-diff");
    expect(usePrDialog.getState().sampleTitle).toBe("Sample Title");
    expect(usePrDialog.getState().prUrl).toBe("");
    expect(usePrDialog.getState().result).toBeNull();

    // Closing resets everything for the next open
    usePrDialog.getState().setResult(dummyResult);
    usePrDialog.getState().setCopied(true);
    usePrDialog.getState().setOpen(false);
    let closed = usePrDialog.getState();
    expect(closed.open).toBe(false);
    expect(closed.diff).toBe("");
    expect(closed.prUrl).toBe("");
    expect(closed.result).toBeNull();
    expect(closed.error).toBeNull();
    expect(closed.copied).toBe(false);

    // Reopening starts fresh
    usePrDialog.getState().setOpen(true);
    closed = usePrDialog.getState();
    expect(closed.open).toBe(true);
    expect(closed.diff).toBe("");
    expect(closed.result).toBeNull();
  });
});
