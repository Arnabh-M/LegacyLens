import { describe, expect, it } from "vitest";

import type { ActionItem, ActionPlan } from "../../api/types";
import { BUCKETS, TIER_COLOR, bucketCounts, planText, stripShares, tierText } from "./actions";

const it_ = (n: number): ActionItem[] =>
  Array.from({ length: n }, (_, i) => ({ id: `Program:P${i}`, name: `P${i}`, label: "Program", reason: "", evidence: [], confidence: "certain", riskScore: null }));

const plan = (c: number, t: number, s: number, a: number, pct = 95, total = 105): ActionPlan => ({
  basis: "field", mustChange: it_(c), mustTest: it_(t), safe: it_(s), manualAudit: it_(a),
  rules: {}, certainLinks: 0, totalLinks: total, confidencePct: pct,
});

describe("action plan helpers", () => {
  it("counts every bucket, empty ones included", () => {
    expect(bucketCounts(plan(25, 11, 0, 2))).toEqual({ must_change: 25, must_test: 11, safe: 0, manual_audit: 2 });
  });

  it("reads as one line, with the real confidence", () => {
    expect(planText(plan(25, 11, 0, 2))).toBe("25 to change · 11 to test · 0 safe · 2 to audit · 95% of 105 links certain");
    expect(planText(plan(0, 0, 0, 0, 100, 0))).toContain("no links yet");
  });

  it("adds the approval tier when the server sent one", () => {
    const tier = { level: 3 as const, name: "Controlled", approver: "Change board", reasons: ["r"], sensitive: [] };
    expect(tierText(tier)).toBe("Tier 3 · Change board");
    expect(planText({ ...plan(25, 11, 0, 2), tier })).toMatch(/links certain · Tier 3 · Change board$/);
    expect(TIER_COLOR[1]).not.toBe(TIER_COLOR[3]);
  });

  it("keeps small buckets visible on the strip and gives empty ones no width", () => {
    const s = stripShares(plan(25, 11, 0, 2));
    expect(s.safe).toBe(0);
    expect(s.manual_audit).toBeGreaterThanOrEqual(0.04);
    expect(BUCKETS.reduce((sum, b) => sum + s[b], 0)).toBeCloseTo(1);
    expect(Object.values(stripShares(plan(0, 0, 0, 0)))).toEqual([0, 0, 0, 0]);
  });
});
