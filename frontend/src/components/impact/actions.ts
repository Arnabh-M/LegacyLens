// Pure helpers for the traffic-light action plan (D-076). Unit-tested in actions.test.ts.

import type { ActionBucket, ActionItem, ActionPlan, ApprovalTier } from "../../api/types";

export const BUCKETS: ActionBucket[] = ["must_change", "must_test", "safe", "manual_audit"];

export const BUCKET_TEXT: Record<ActionBucket, { label: string; verb: string; empty: string }> = {
  must_change: { label: "Must change", verb: "to change", empty: "Nothing has to be edited." },
  must_test: { label: "Must test", verb: "to test", empty: "Nothing else needs re-testing." },
  safe: { label: "Safe", verb: "safe", empty: "Nothing is proven safe for this change." },
  manual_audit: { label: "Manual audit", verb: "to audit", empty: "Every call was resolved. Nothing is hidden." },
};

/** Text colour per bucket, as CSS variables (no raw colours outside the theme files).
 * Inside the Schematic workspace `--ll-ok` is plain ink, so Safe uses its own green there. */
export const BUCKET_COLOR: Record<ActionBucket, string> = {
  must_change: "var(--ll-danger)",
  must_test: "var(--ll-warn)",
  safe: "var(--sx-safe-text, var(--ll-ok))",
  manual_audit: "var(--ll-text)",
};

export function itemsIn(plan: ActionPlan, b: ActionBucket): ActionItem[] {
  return { must_change: plan.mustChange, must_test: plan.mustTest, safe: plan.safe, manual_audit: plan.manualAudit }[b];
}

export function bucketCounts(plan: ActionPlan): Record<ActionBucket, number> {
  return Object.fromEntries(BUCKETS.map((b) => [b, itemsIn(plan, b).length])) as Record<ActionBucket, number>;
}

/** One line for screen readers and the folded drawer: "25 to change · 11 to test · …". */
export function planText(plan: ActionPlan): string {
  const c = bucketCounts(plan);
  const links = plan.totalLinks ? `${plan.confidencePct}% of ${plan.totalLinks} links certain` : "no links yet";
  const tier = plan.tier ? ` · ${tierText(plan.tier)}` : "";
  return `${BUCKETS.map((b) => `${c[b]} ${BUCKET_TEXT[b].verb}`).join(" · ")} · ${links}${tier}`;
}

/** Approval tier colours (D-077): the same traffic light, from green (routine) to red. */
export const TIER_COLOR: Record<ApprovalTier["level"], string> = {
  1: BUCKET_COLOR.safe,
  2: BUCKET_COLOR.must_test,
  3: BUCKET_COLOR.must_change,
};

/** "Tier 3 · Change board". */
export function tierText(t: ApprovalTier): string {
  return `Tier ${t.level} · ${t.approver}`;
}

/** Widths (0..1) of the traffic strip. A non-empty bucket never shrinks below `min`, so a
 * couple of unresolved calls stay visible next to 25 programs; an empty one gets nothing. */
export function stripShares(plan: ActionPlan, min = 0.04): Record<ActionBucket, number> {
  const c = bucketCounts(plan);
  const total = BUCKETS.reduce((s, b) => s + c[b], 0);
  const out = Object.fromEntries(BUCKETS.map((b) => [b, 0])) as Record<ActionBucket, number>;
  if (!total) return out;
  const raw = BUCKETS.map((b) => (c[b] ? Math.max(c[b] / total, min) : 0));
  const sum = raw.reduce((s, x) => s + x, 0);
  BUCKETS.forEach((b, i) => { out[b] = raw[i]! / sum; });
  return out;
}
