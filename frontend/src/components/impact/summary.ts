// Pure helpers for the impact drawer (unit-tested in summary.test.ts).

import type { ChangeTag, ChecklistItem, GraphEdge, GraphNode } from "../../api/types";

/** The confidence honesty meter: "95% of links in this view are certain". */
export function honesty(edges: Pick<GraphEdge, "confidence">[]) {
  const certain = edges.filter((e) => e.confidence === "certain").length;
  const inferred = edges.filter((e) => e.confidence === "inferred").length;
  const unresolved = edges.filter((e) => e.confidence === "unresolved").length;
  const total = certain + inferred + unresolved;
  const share = (n: number) => (total ? n / total : 0);
  return {
    certain, inferred, unresolved, total,
    // Round down, so 99.6% certain never claims "100%" while a guess is on screen.
    pct: total ? Math.floor((certain / total) * 100) : 100,
    share: { certain: share(certain), inferred: share(inferred), unresolved: share(unresolved) },
  };
}

/** Chip colours per change tag (Tailwind token classes). */
export const TAG_STYLE: Record<ChangeTag, string> = {
  must_change: "border-danger/50 text-danger", must_test: "border-warn/50 text-warn", safe: "border-ok/50 text-ok",
};

export const TAG_TEXT: Record<ChangeTag, { label: string; hint: string }> = {
  must_change: { label: "Must change", hint: "The code itself has to be edited" },
  must_test: { label: "Must test", hint: "No edit expected, but recompile and re-test" },
  safe: { label: "Safe", hint: "Not affected by this kind of change" },
};

export function countTags(items: Pick<ChecklistItem, "tag">[]): Record<ChangeTag, number> {
  const out: Record<ChangeTag, number> = { must_change: 0, must_test: 0, safe: 0 };
  for (const i of items) out[i.tag]++;
  return out;
}

/** Affected items grouped by hop (1, 2, …), each group sorted by type then name. */
export function byHop(nodes: GraphNode[], startId: string): [number, GraphNode[]][] {
  const groups = new Map<number, GraphNode[]>();
  for (const n of nodes) {
    if (n.id === startId) continue;
    const h = n.hop ?? 0;
    groups.set(h, [...(groups.get(h) ?? []), n]);
  }
  return [...groups.entries()].sort((a, b) => a[0] - b[0])
    .map(([h, ns]) => [h, ns.sort((a, b) => a.label.localeCompare(b.label) || a.name.localeCompare(b.name))]);
}

/** Possible targets of an unresolved call, when static analysis found some candidates. */
export function candidates(node: GraphNode | undefined): string[] {
  const c = node?.props.candidates;
  return Array.isArray(c) ? c.filter((x): x is string => typeof x === "string") : [];
}
