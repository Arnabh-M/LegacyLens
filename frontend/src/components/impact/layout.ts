// Pure layout for the impact map (no DOM, unit-tested in layout.test.ts).
//
// The start sits at (0, 0). Each hop that arrives becomes a new band of columns further out:
// downstream (what it affects) to the right, upstream (what it depends on) to the left.
// A band is placed once, when its hop arrives, and never moves again: later hops only add
// bands outside it. That keeps the "no reshuffle" promise (D-025) while results stream in.

import type { GraphNode, NodeLabel } from "../../api/types";

export const COL_W = 200; // distance between columns
export const ROW_H = 78; // distance between rows
export const ROWS = 6; // at most this many nodes stacked in one column (screens are wider than tall)
const BAND_GAP = 40; // extra space between hop bands, so each hop reads as a group

/** Within a band, nodes are grouped by type in reading order, riskiest first. */
const ORDER: NodeLabel[] = ["Copybook", "Field", "Column", "Paragraph", "Program", "Module",
  "Table", "BusinessRule", "Job", "Transaction", "Unknown", "Domain", "System"];

export interface Point { x: number; y: number }
export interface ImpactLayout {
  pos: Record<string, Point>;
  /** How far out each side already reaches (x of its outermost column, 0 = only the start). */
  reach: { up: number; down: number };
}

export const emptyLayout = (startId: string): ImpactLayout =>
  ({ pos: { [startId]: { x: 0, y: 0 } }, reach: { up: 0, down: 0 } });

const risk = (n: GraphNode) => (typeof n.props.riskScore === "number" ? n.props.riskScore : 0);

export function sortBand(nodes: GraphNode[]): GraphNode[] {
  return [...nodes].sort((a, b) =>
    ORDER.indexOf(a.label) - ORDER.indexOf(b.label) || risk(b) - risk(a) || a.name.localeCompare(b.name));
}

/** Add a band per side for the nodes that are new; everything already placed stays put. */
export function placeBand(layout: ImpactLayout, nodes: GraphNode[]): ImpactLayout {
  const fresh = nodes.filter((n, i) => !layout.pos[n.id] && nodes.findIndex((m) => m.id === n.id) === i);
  if (!fresh.length) return layout;
  const pos = { ...layout.pos };
  const reach = { ...layout.reach };
  for (const side of ["down", "up"] as const) {
    const band = sortBand(fresh.filter((n) => (n.direction === "upstream" ? "up" : "down") === side));
    if (!band.length) continue;
    const sign = side === "down" ? 1 : -1;
    const cols = Math.ceil(band.length / ROWS);
    const rows = Math.ceil(band.length / cols); // balanced: 14 nodes -> 3 columns of 5, not 6+6+2
    const first = Math.abs(reach[side]) + COL_W + (reach[side] === 0 ? 0 : BAND_GAP);
    band.forEach((n, i) => {
      const col = Math.floor(i / rows);
      const inCol = Math.min(rows, band.length - col * rows);
      const row = i % rows;
      pos[n.id] = { x: sign * (first + col * COL_W), y: (row - (inCol - 1) / 2) * ROW_H };
    });
    reach[side] = sign * (first + (cols - 1) * COL_W);
  }
  return { pos, reach };
}

/** Opacity by distance: the start and hop 1 are solid, further hops fade (never below 0.45). */
export const fade = (hop: number | null | undefined) => Math.max(0.45, 1 - 0.15 * Math.max(0, (hop ?? 0) - 1));
