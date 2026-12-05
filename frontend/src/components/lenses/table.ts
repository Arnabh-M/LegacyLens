// Ranked table rows: build, sort, filter (pure, unit-tested).

import type { ChangeTag, Confidence, NodeLabel } from "../../api/types";
import { reachConfidence, riskOf, TAG_ORDER, whereItLives, type LensResult } from "./result";

export interface Row {
  id: string;
  label: NodeLabel;
  name: string;
  where: string | null;
  risk: number | null;
  band: string | null;
  hop: number | null;
  direction: "start" | "upstream" | "downstream" | null;
  confidence: Confidence | null;
  tag: ChangeTag | null;
}

export type SortKey = "name" | "label" | "where" | "risk" | "hop" | "direction" | "confidence" | "tag";
export interface Sort { key: SortKey; desc: boolean }

export function rowsOf(r: LensResult): Row[] {
  const conf = reachConfidence(r.nodes, r.edges);
  return r.nodes.map((n) => {
    const tag = r.tags[n.id];
    return {
      id: n.id, label: n.label, name: n.name, where: whereItLives(n), risk: riskOf(n),
      band: typeof n.props.riskBand === "string" ? n.props.riskBand : null,
      hop: n.hop ?? null,
      direction: n.id === r.startId ? "start" : (n.direction ?? null),
      // A checklist item knows exactly how the program uses the field.
      confidence: tag ? tag.confidence : conf[n.id] ?? null,
      tag: tag?.tag ?? null,
    };
  });
}

/** Field impact: what must change first, then the riskiest. Otherwise riskiest first. */
export function defaultSort(r: LensResult): Sort {
  return Object.keys(r.tags).length ? { key: "tag", desc: false } : { key: "risk", desc: true };
}

const DIR: Record<string, number> = { start: 0, upstream: 1, downstream: 2 };
const CONF: Record<Confidence, number> = { certain: 0, inferred: 1, unresolved: 2 };

function value(row: Row, key: SortKey): string | number | null {
  switch (key) {
    case "tag": return row.tag ? TAG_ORDER[row.tag] : null;
    case "direction": return row.direction ? DIR[row.direction] ?? null : null;
    case "confidence": return row.confidence ? CONF[row.confidence] : null;
    case "risk": return row.risk;
    case "hop": return row.hop;
    default: return row[key];
  }
}

/** Sort by one column; empty values always go last; ties: riskiest, then by name. */
export function sortRows(rows: Row[], { key, desc }: Sort): Row[] {
  const cmp = (a: string | number, b: string | number) =>
    typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b));
  return [...rows].sort((x, y) => {
    const a = value(x, key);
    const b = value(y, key);
    if (a === null && b !== null) return 1;
    if (b === null && a !== null) return -1;
    if (a !== null && b !== null && a !== b) return desc ? cmp(b, a) : cmp(a, b);
    return (y.risk ?? -1) - (x.risk ?? -1) || x.name.localeCompare(y.name);
  });
}

export function filterRows(rows: Row[], text: string, labels: ReadonlySet<NodeLabel>): Row[] {
  const q = text.trim().toLowerCase();
  return rows.filter((r) => (labels.size === 0 || labels.has(r.label))
    && (!q || r.name.toLowerCase().includes(q) || (r.where ?? "").toLowerCase().includes(q)));
}

/** How many of each type, most common first (for the filter chips). */
export function labelCounts(rows: readonly { label: NodeLabel }[]): [NodeLabel, number][] {
  const m = new Map<NodeLabel, number>();
  for (const r of rows) m.set(r.label, (m.get(r.label) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
