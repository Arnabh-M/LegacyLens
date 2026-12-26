// Lineage (Sankey) for the current result (pure, unit-tested). D-061.
//
// Columns are fixed by type, so the picture always reads the same way:
//   data items & layouts → programs & columns → tables → jobs & screen actions.
// Each graph link that crosses columns becomes a flow; its width is how many links it stands
// for. Links inside a column (CALLS between programs) and rules are not data flow: the Graph,
// Table and Cards lenses show those.

import type { GraphEdge, GraphNode, NodeLabel } from "../../api/types";
import type { LensResult } from "./result";

export type FlowKind = "uses" | "includes" | "stored" | "column" | "reads" | "writes" | "readwrite" | "runs" | "starts";

export interface FlowNode { id: string; name: string; label: NodeLabel; col: number }
export interface FlowLink { source: string; target: string; kind: FlowKind; value: number }
export interface Flow { nodes: FlowNode[]; links: FlowLink[]; columns: string[]; unlinked: number }

const LAYER: Partial<Record<NodeLabel, number>> = {
  Field: 0, Copybook: 0, Program: 1, Column: 1, Table: 2, Job: 3, Transaction: 3,
};
const COLUMN_NAMES = ["Data items & layouts", "Programs & columns", "Tables", "Jobs & screen actions"];

/** How a graph link becomes a flow: [kind, does the flow run against the link's direction?]. */
const MAP: Record<string, [FlowKind, boolean]> = {
  USES_FIELD: ["uses", true], // Program -> Field becomes Field => Program
  INCLUDES: ["includes", true], // Program -> Copybook becomes Copybook => Program
  MAPS_TO: ["stored", false], // Field -> Column
  HAS_COLUMN: ["column", true], // Table -> Column becomes Column => Table
  READS: ["reads", false],
  WRITES: ["writes", false],
  RUNS: ["runs", true], // Job -> Program becomes Program => Job
  INVOKES: ["starts", true],
};

function weight(e: GraphEdge): number {
  const via = e.props.via;
  return Array.isArray(via) && via.length ? via.length : 1; // a derived link stands for its paragraphs
}

export function buildFlow(r: LensResult): Flow {
  const byId = new Map(r.nodes.map((n) => [n.id, n]));
  const pairs = new Map<string, FlowLink>();
  for (const e of r.edges) {
    const m = MAP[e.type];
    const a = byId.get(e.source);
    const b = byId.get(e.target);
    if (!m || !a || !b) continue;
    const [from, to] = m[1] ? [b, a] : [a, b];
    const lf = LAYER[from.label];
    const lt = LAYER[to.label];
    if (lf === undefined || lt === undefined || lf >= lt) continue;
    const key = `${from.id}|${to.id}`;
    const old = pairs.get(key);
    if (old) {
      old.value += weight(e);
      if (old.kind !== m[0]) old.kind = "readwrite"; // only READS + WRITES share a pair
    } else pairs.set(key, { source: from.id, target: to.id, kind: m[0], value: weight(e) });
  }
  // The strongest link from the left only: a program that uses the field doesn't also need
  // the "includes its layout" flow.
  const usesInto = new Set([...pairs.values()].filter((l) => l.kind === "uses").map((l) => l.target));
  const links = [...pairs.values()].filter((l) => !(l.kind === "includes" && usesInto.has(l.target)));

  const linked = new Set(links.flatMap((l) => [l.source, l.target]));
  const used = [...new Set([...linked].map((id) => LAYER[byId.get(id)!.label]!))].sort((x, y) => x - y);
  const col = new Map(used.map((layer, i) => [layer, i]));
  const nodes = r.nodes.filter((n) => linked.has(n.id))
    .map((n: GraphNode) => ({ id: n.id, name: n.name, label: n.label, col: col.get(LAYER[n.label]!)! }));
  return { nodes, links, columns: used.map((l) => COLUMN_NAMES[l] ?? ""), unlinked: r.nodes.length - nodes.length };
}

// ---------------------------------------------------------------------------------- layout

export interface PlacedNode extends FlowNode { x: number; y: number; h: number; value: number }
export interface PlacedLink extends FlowLink { x0: number; x1: number; y0: number; y1: number; w: number }
export interface FlowLayout { nodes: PlacedNode[]; links: PlacedLink[]; width: number; height: number }

export const NODE_W = 12;
const GAP = 10;
const MIN_H = 3;

/** Place the flow in a width × height box: fixed columns, nodes ordered by where their
 * sources sit (fewer crossings), heights and link widths proportional to their value. */
export function layoutFlow(flow: Flow, width: number, height: number): FlowLayout {
  const ncol = Math.max(1, flow.columns.length);
  const into = new Map<string, FlowLink[]>();
  const out = new Map<string, FlowLink[]>();
  for (const l of flow.links) {
    into.set(l.target, [...(into.get(l.target) ?? []), l]);
    out.set(l.source, [...(out.get(l.source) ?? []), l]);
  }
  const sum = (ls: FlowLink[] | undefined) => (ls ?? []).reduce((s, l) => s + l.value, 0);
  const value = new Map(flow.nodes.map((n) => [n.id, Math.max(sum(into.get(n.id)), sum(out.get(n.id)), 1)]));
  const cols: FlowNode[][] = Array.from({ length: ncol }, () => []);
  for (const n of flow.nodes) cols[n.col]?.push(n);

  // One scale for every column, so equal values get equal heights.
  const k = Math.min(...cols.filter((c) => c.length).map((c) =>
    (height - GAP * (c.length - 1)) / c.reduce((s, n) => s + value.get(n.id)!, 0)));
  const placed = new Map<string, PlacedNode>();
  const centre = (id: string) => { const p = placed.get(id); return p ? p.y + p.h / 2 : 0; };
  cols.forEach((c, i) => {
    const order = i === 0
      ? [...c].sort((a, b) => value.get(b.id)! - value.get(a.id)! || a.name.localeCompare(b.name))
      : [...c].map((n) => {
          const ins = (into.get(n.id) ?? []).filter((l) => placed.has(l.source));
          const w = sum(ins);
          return { n, bary: w ? ins.reduce((s, l) => s + centre(l.source) * l.value, 0) / w : Infinity };
        }).sort((a, b) => a.bary - b.bary || a.n.name.localeCompare(b.n.name)).map((x) => x.n);
    const total = order.reduce((s, n) => s + Math.max(MIN_H, value.get(n.id)! * k), 0) + GAP * (order.length - 1);
    let y = Math.max(0, (height - total) / 2);
    const x = ncol === 1 ? 0 : (i * (width - NODE_W)) / (ncol - 1);
    for (const n of order) {
      const h = Math.max(MIN_H, value.get(n.id)! * k);
      placed.set(n.id, { ...n, x, y, h, value: value.get(n.id)! });
      y += h + GAP;
    }
  });

  // Stack each node's links along its edge, in the order of the node at the other end.
  const offOut = new Map<string, number>();
  const offIn = new Map<string, number>();
  const sorted = [...flow.links].sort((a, b) => centre(a.source) - centre(b.source) || centre(a.target) - centre(b.target));
  const links: PlacedLink[] = sorted.map((l) => {
    const s = placed.get(l.source)!;
    const t = placed.get(l.target)!;
    const w = Math.max(1, l.value * k);
    const so = offOut.get(s.id) ?? 0;
    const to = offIn.get(t.id) ?? 0;
    offOut.set(s.id, so + w);
    offIn.set(t.id, to + w);
    return { ...l, x0: s.x + NODE_W, x1: t.x, y0: s.y + so + w / 2, y1: t.y + to + w / 2, w };
  });
  return { nodes: [...placed.values()], links, width, height };
}

/** The SVG path of a link band's centre line (drawn with stroke-width = w). */
export function linkPath(l: Pick<PlacedLink, "x0" | "x1" | "y0" | "y1">): string {
  const xm = (l.x0 + l.x1) / 2;
  return `M${l.x0},${l.y0}C${xm},${l.y0} ${xm},${l.y1} ${l.x1},${l.y1}`;
}

/** Enough height that labels in the busiest column don't overlap (about 16 px a node). */
export function flowHeight(flow: Flow, available: number): number {
  const busiest = Math.max(0, ...flow.columns.map((_, i) => flow.nodes.filter((n) => n.col === i).length));
  return Math.max(available, busiest * 16 + 20);
}

// ---------------------------------------------------------------------------------- chain & zoom

export const ZOOM_MIN = 0.45;
export const ZOOM_MAX = 2.2;

export interface ChainTrace {
  nodes: Set<string>;
  links: Set<string>;
  upstreamCount: number;
  downstreamCount: number;
}

const linkKey = (source: string, target: string) => `${source}|${target}`;

function walkReach(adj: Map<string, string[]>, start: string): Set<string> {
  const seen = new Set<string>();
  const stack = [...(adj.get(start) ?? [])];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id) || id === start) continue;
    seen.add(id);
    for (const nxt of adj.get(id) ?? []) {
      if (!seen.has(nxt)) stack.push(nxt);
    }
  }
  return seen;
}

function buildAdjacency(flow: Flow) {
  const up = new Map<string, string[]>();
  const down = new Map<string, string[]>();
  for (const l of flow.links) {
    down.set(l.source, [...(down.get(l.source) ?? []), l.target]);
    up.set(l.target, [...(up.get(l.target) ?? []), l.source]);
  }
  return { up, down };
}

/** Trace the full connected upstream + downstream chain of `focusId` in the Sankey flow. */
export function traceChain(flow: Flow, focusId: string): ChainTrace {
  const { up, down } = buildAdjacency(flow);
  const upNodes = walkReach(up, focusId);
  const downNodes = walkReach(down, focusId);
  const nodes = new Set<string>([focusId, ...upNodes, ...downNodes]);
  const upSet = new Set<string>([focusId, ...upNodes]);
  const downSet = new Set<string>([focusId, ...downNodes]);
  const links = new Set<string>();
  for (const l of flow.links) {
    const inUp = upSet.has(l.source) && upSet.has(l.target);
    const inDown = downSet.has(l.source) && downSet.has(l.target);
    if (inUp || inDown) links.add(linkKey(l.source, l.target));
  }
  return { nodes, links, upstreamCount: upNodes.size, downstreamCount: downNodes.size };
}

/** Trace the full upstream chain of `source` and downstream chain of `target` through a ribbon. */
export function traceLinkChain(flow: Flow, source: string, target: string): ChainTrace {
  const { up, down } = buildAdjacency(flow);
  const upNodes = walkReach(up, source);
  const downNodes = walkReach(down, target);
  const upSet = new Set<string>([source, ...upNodes]);
  const downSet = new Set<string>([target, ...downNodes]);
  const nodes = new Set<string>([...upSet, ...downSet]);
  const links = new Set<string>([linkKey(source, target)]);
  for (const l of flow.links) {
    if ((upSet.has(l.source) && upSet.has(l.target)) || (downSet.has(l.source) && downSet.has(l.target))) {
      links.add(linkKey(l.source, l.target));
    }
  }
  return { nodes, links, upstreamCount: upSet.size, downstreamCount: downSet.size };
}

/** Node count per stage column, in column order. */
export function stageCounts(flow: Flow): number[] {
  return flow.columns.map((_, i) => flow.nodes.filter((n) => n.col === i).length);
}

/** Stage short uppercase label for drafting headers. */
export function stageHeading(colName: string): string {
  if (colName.startsWith("Data items")) return "FIELDS";
  if (colName.startsWith("Programs")) return "PROGRAMS";
  if (colName.startsWith("Tables")) return "DATA STORES";
  if (colName.startsWith("Jobs")) return "JOBS";
  return colName.toUpperCase();
}

export function clampZoom(k: number, min = ZOOM_MIN, max = ZOOM_MAX): number {
  return Math.min(max, Math.max(min, k));
}

export function fitTransform(
  contentW: number,
  contentH: number,
  viewW: number,
  viewH: number,
  pad = 24,
): { k: number; x: number; y: number } {
  if (contentW <= 0 || contentH <= 0 || viewW <= 0 || viewH <= 0) return { k: 1, x: 0, y: 0 };
  const availW = Math.max(40, viewW - pad * 2);
  const availH = Math.max(40, viewH - pad * 2);
  const k = clampZoom(Math.min(availW / contentW, availH / contentH, 1.15));
  const x = (viewW - contentW * k) / 2;
  const y = (viewH - contentH * k) / 2;
  return { k, x, y };
}
