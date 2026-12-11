// Pure column layout for the schematic impact/answer drawing (GRAPH_UI_PROMPT §7). No DOM; unit-tested.
//
// Read left to right. Field subject: RUNS (−2) · USES THE FIELD (−1) · FIELD (0) · STORED IN (+1) ·
// GOVERNED BY (+2). Any other subject: columns by signed hop (upstream left, downstream right).
// Rows are append-only: a node keeps its row for the life of a result, so streaming hops, expanding a
// cluster or resizing panels never moves what is already drawn (D-025). New arrivals in a column are
// ordered by barycentre (to cut crossings), then risk, then name.

import type { GraphEdge, GraphNode, NodeLabel } from "../../../api/types";

export type Mode = "field" | "generic";
export type Dir = "up" | "down" | "none";

export const COL_GAP = 215; // distance between column centres
export const FIELD_Y = 224; // centre of the subject (row 0 of column 0)
const TOP = 0;

export const WIDTH: Partial<Record<NodeLabel, number>> = {
  Program: 128, Job: 128, Transaction: 128, Copybook: 150, Field: 150, Table: 120, Column: 120,
  BusinessRule: 150, Paragraph: 128, Module: 140, Domain: 140,
};
export const HEIGHT: Partial<Record<NodeLabel, number>> = {
  Program: 34, Job: 30, Transaction: 30, Copybook: 30, Table: 34, Column: 34, BusinessRule: 60,
};
const SUBJECT_H = 64;
const nodeW = (l: NodeLabel) => WIDTH[l] ?? 128;
const nodeH = (l: NodeLabel) => HEIGHT[l] ?? 34;

/** Visible rows per column before the rest folds into a "+N" cluster. */
export const LIMIT = 8;
const LIMIT_RULES = 3;

const risk = (n: GraphNode) => (typeof n.props.riskScore === "number" ? n.props.riskScore : 0);

export function modeOf(start: GraphNode | undefined): Mode {
  return start?.label === "Field" ? "field" : "generic";
}

/** Which column a node is drawn in; null = not a row of its own (unresolved diamonds, folded columns). */
export function columnOf(n: GraphNode, mode: Mode, startId: string, folded: ReadonlySet<string>): number | null {
  if (n.id === startId) return 0;
  if (n.label === "Unknown" || folded.has(n.id)) return null;
  if (mode === "field") {
    switch (n.label) {
      case "Job": case "Transaction": return -2;
      case "Program": case "Paragraph": return -1;
      case "Copybook": return 0;
      case "Table": case "Column": return 1;
      case "BusinessRule": return 2;
      default: break;
    }
  }
  const hop = Math.max(1, n.hop ?? 1);
  return n.direction === "upstream" ? -hop : hop;
}

/** Column headers, in plain words (GRAPH_UI_PROMPT §3). */
export function columnTitle(col: number, mode: Mode, start: GraphNode | undefined): string {
  if (mode === "field") return ({ [-2]: "RUNS", [-1]: "USES THE FIELD", 0: "FIELD", 1: "STORED IN", 2: "GOVERNED BY" } as Record<number, string>)[col] ?? (col < 0 ? "UPSTREAM" : "DOWNSTREAM");
  const program = start?.label === "Program";
  if (col === 0) return `THIS ${(start?.label === "BusinessRule" ? "RULE" : start?.label ?? "ITEM").toUpperCase()}`;
  if (col === -1) return program ? "CALLED BY" : "USED BY";
  if (col === 1) return program ? "CALLS · USES" : "USES";
  return col < 0 ? "UPSTREAM" : "DOWNSTREAM";
}

export const dirOf = (col: number): Dir => (col < 0 ? "up" : col > 0 ? "down" : "none");

/** Table columns are folded into their table (second line "col cust_acct_no"), when the table is drawn. */
export function foldColumns(nodes: Record<string, GraphNode>, edges: GraphEdge[]): { folded: Set<string>; owner: Record<string, string>; colName: Record<string, string> } {
  const folded = new Set<string>();
  const owner: Record<string, string> = {};
  const colName: Record<string, string> = {};
  for (const e of edges) {
    if (e.type !== "HAS_COLUMN" || !nodes[e.source] || !nodes[e.target]) continue;
    folded.add(e.target);
    owner[e.target] = e.source;
    colName[e.source] ??= nodes[e.target]!.name;
  }
  return { folded, owner, colName };
}

/** Programs that only include the copybook (never use the field): the "recompile" chip. */
export function includeOnly(nodes: Record<string, GraphNode>, edges: GraphEdge[], startId: string): Set<string> {
  const uses = new Set(edges.filter((e) => e.type === "USES_FIELD" && e.target === startId).map((e) => e.source));
  const incl = new Set(edges.filter((e) => e.type === "INCLUDES").map((e) => e.source));
  return new Set([...incl].filter((id) => nodes[id]?.label === "Program" && !uses.has(id)));
}

// ---- Placement (append-only rows) ----------------------------------------------------------------

export interface Placement { startId: string; rows: Record<number, string[]>; at: Record<string, number> }

export const emptyPlacement = (startId: string): Placement => ({ startId, rows: { 0: [startId] }, at: { [startId]: 0 } });

/** Add the nodes that have no row yet; everything already placed keeps its row. */
export function place(prev: Placement, nodes: Record<string, GraphNode>, edges: GraphEdge[], mode: Mode): Placement {
  const { folded } = foldColumns(nodes, edges);
  const fresh: Record<number, GraphNode[]> = {};
  for (const n of Object.values(nodes)) {
    if (prev.at[n.id] !== undefined) continue;
    const c = columnOf(n, mode, prev.startId, folded);
    if (c === null) continue;
    (fresh[c] ??= []).push(n);
  }
  const cols = Object.keys(fresh).map(Number);
  if (!cols.length) return prev;
  const rows = { ...prev.rows };
  const at = { ...prev.at };
  // Inner columns first, so outer ones can sort by their (now placed) neighbours.
  for (const c of cols.sort((a, b) => Math.abs(a) - Math.abs(b))) {
    const inner = c === 0 ? 0 : c - Math.sign(c);
    const index = new Map((rows[inner] ?? []).map((id, i) => [id, i]));
    const bary = (id: string) => {
      const ks = edges.flatMap((e) => (e.source === id ? [e.target] : e.target === id ? [e.source] : []))
        .map((o) => index.get(o)).filter((i): i is number => i !== undefined);
      return ks.length ? ks.reduce((a, b) => a + b, 0) / ks.length : 1e9;
    };
    const sorted = fresh[c]!.sort((a, b) =>
      // Copybooks sit above the field in column 0.
      (c === 0 ? (a.label === "Copybook" ? -1 : 1) - (b.label === "Copybook" ? -1 : 1) : 0)
      || bary(a.id) - bary(b.id) || risk(b) - risk(a) || a.name.localeCompare(b.name));
    const list = [...(rows[c] ?? [])];
    for (const n of sorted) { at[n.id] = c; list.push(n.id); }
    rows[c] = list;
  }
  return { ...prev, rows, at };
}

// ---- Geometry ------------------------------------------------------------------------------------

export interface Box {
  key: string; // node id, or "cluster:<col>", "chip:include"
  kind: "node" | "cluster" | "chip" | "diamond";
  id?: string;
  col: number;
  x: number; y: number; w: number; h: number; // centre x/y
  count?: number;
  hidden?: string[];
  letter?: string;
  dotted?: boolean; // an include-only program, shown after expanding the chip
}

export interface Geometry {
  boxes: Box[];
  /** Where a node is drawn: its own box, or the cluster/chip it is folded into. */
  home: Record<string, string>;
  cols: number[];
}

export function geometry(
  pl: Placement, nodes: Record<string, GraphNode>, opts: {
    expanded: ReadonlySet<string>; inclOnly: ReadonlySet<string>; letters: Record<string, string>;
    unknownFrom: Record<string, string>; hidden: (n: GraphNode) => boolean; folded?: ReadonlySet<string>;
  },
): Geometry {
  const boxes: Box[] = [];
  const home: Record<string, string> = {};
  const cols = Object.keys(pl.rows).map(Number).sort((a, b) => a - b);
  for (const c of cols) {
    const x = c * COL_GAP;
    const ids = pl.rows[c]!.filter((id) => nodes[id] && !opts.folded?.has(id) && !opts.hidden(nodes[id]!));
    const main = ids.filter((id) => !opts.inclOnly.has(id));
    const incl = ids.filter((id) => opts.inclOnly.has(id));
    const isRules = main.length > 0 && main.every((id) => nodes[id]!.label === "BusinessRule");
    const limit = c === 0 ? Infinity : isRules ? LIMIT_RULES : LIMIT;
    const open = opts.expanded.has(`cluster:${c}`);
    const shown = open ? main : main.slice(0, limit);
    const rest = open ? [] : main.slice(limit);
    const pitch = isRules ? 70 : 56;
    // Left columns grow down from the top; column 0 centres the subject; right columns start one
    // row above the subject's centre and grow down. Fixed anchors = nothing moves later.
    let y: number;
    if (c < 0) y = TOP + nodeH(nodes[shown[0] ?? main[0] ?? ""]?.label ?? "Program") / 2;
    else if (c === 0) y = FIELD_Y;
    else y = FIELD_Y - pitch;
    if (c === 0) {
      const above = shown.filter((id) => id !== pl.startId);
      const start = nodes[pl.startId];
      if (start) { boxes.push({ key: start.id, kind: "node", id: start.id, col: 0, x, y: FIELD_Y, w: 150, h: SUBJECT_H }); home[start.id] = start.id; }
      above.forEach((id, i) => {
        const n = nodes[id]!;
        const h = nodeH(n.label);
        const cy = FIELD_Y - SUBJECT_H / 2 - 40 - h / 2 - i * (h + 16);
        boxes.push({ key: id, kind: "node", id, col: 0, x, y: cy, w: nodeW(n.label), h });
        home[id] = id;
      });
      continue;
    }
    for (const id of shown) {
      const n = nodes[id]!;
      boxes.push({ key: id, kind: "node", id, col: c, x, y, w: nodeW(n.label), h: nodeH(n.label) });
      home[id] = id;
      y += pitch;
    }
    if (rest.length) {
      const w = nodeW(nodes[rest[0]!]!.label);
      const h = isRules ? 28 : 40;
      boxes.push({ key: `cluster:${c}`, kind: "cluster", col: c, x, y: y - pitch / 2 + h / 2 + (isRules ? 14 : 0), w, h, count: rest.length, hidden: rest });
      for (const id of rest) home[id] = `cluster:${c}`;
      y += h + 12;
    }
    if (incl.length) {
      const inclOpen = opts.expanded.has("chip:include");
      boxes.push({ key: "chip:include", kind: "chip", col: c, x, y: y - pitch / 2 + 20, w: 128, h: 40, count: incl.length, hidden: inclOpen ? [] : incl });
      y += 52;
      if (inclOpen) {
        for (const id of incl) {
          boxes.push({ key: id, kind: "node", id, col: c, x, y: y - pitch / 2 + 17, w: 128, h: 34, dotted: true });
          home[id] = id;
          y += pitch;
        }
      } else for (const id of incl) home[id] = "chip:include";
    }
  }
  // Unresolved targets: a yellow diamond just right of the program that makes the call.
  const byKey = new Map(boxes.map((b) => [b.key, b]));
  const stack: Record<string, number> = {};
  for (const [unknownId, fromId] of Object.entries(opts.unknownFrom)) {
    if (!nodes[unknownId]) continue;
    const anchor = byKey.get(home[fromId] ?? "");
    if (!anchor) continue;
    const k = stack[anchor.key] = (stack[anchor.key] ?? -1) + 1;
    const key = `diamond:${unknownId}`;
    boxes.push({ key, kind: "diamond", id: unknownId, col: anchor.col, x: anchor.x + anchor.w / 2 + 18 + k * 20, y: anchor.y - anchor.h / 2 + 5, w: 16, h: 16, letter: opts.letters[unknownId] });
    home[unknownId] = key;
  }
  return { boxes, home, cols };
}

// ---- Edges (orthogonal, with shared buses) -------------------------------------------------------

export interface Wire {
  key: string;
  d: string;
  dir: Dir;
  confidence: GraphEdge["confidence"];
  edges: GraphEdge[];
  arrow: "start" | "end" | "none";
}

/** Edge types left off the drawing because the drawing already says them (field mode). */
const IMPLIED = new Set(["INCLUDES", "HAS_COLUMN"]);

export function wires(geo: Geometry, edges: GraphEdge[], mode: Mode, owner: Record<string, string>): { wires: Wire[]; skipped: number } {
  const byKey = new Map(geo.boxes.map((b) => [b.key, b]));
  const where = (id: string) => byKey.get(geo.home[owner[id] ?? id] ?? geo.home[id] ?? "");
  const merged = new Map<string, { a: Box; b: Box; edges: GraphEdge[]; conf: GraphEdge["confidence"]; forward: boolean }>();
  let skipped = 0;
  const rank = { certain: 0, inferred: 1, unresolved: 2 } as const;
  for (const e of edges) {
    if (mode === "field" && IMPLIED.has(e.type)) continue;
    const s = where(e.source);
    const t = where(e.target);
    if (!s || !t || s === t) continue;
    if (Math.abs(s.col - t.col) > 1 && t.kind !== "diamond") { skipped++; continue; }
    const forward = s.col < t.col || (s.col === t.col && s.y <= t.y);
    const [a, b] = forward ? [s, t] : [t, s];
    const key = `${a.key}>${b.key}`;
    const m = merged.get(key);
    if (m) { m.edges.push(e); if (rank[e.confidence] < rank[m.conf]) m.conf = e.confidence; }
    else merged.set(key, { a, b, edges: [e], conf: e.confidence, forward });
  }
  // Fan counts per gap decide where the vertical bus runs.
  const outN = new Map<string, number>();
  const inN = new Map<string, number>();
  for (const { a, b } of merged.values()) {
    if (a.col === b.col) continue;
    outN.set(a.key, (outN.get(a.key) ?? 0) + 1);
    inN.set(b.key, (inN.get(b.key) ?? 0) + 1);
  }
  const rowOf = new Map<string, number>();
  for (const b of geo.boxes) rowOf.set(b.key, geo.boxes.filter((x) => x.col === b.col && x.y < b.y).length);

  const out: Wire[] = [];
  for (const [key, { a, b, edges: es, conf, forward }] of merged) {
    const col = a.col === 0 ? b.col : b.col === 0 ? a.col : a.col;
    const dir: Dir = a.col === b.col && a.col === 0 ? "none" : dirOf(col);
    let d: string;
    if (b.kind === "diamond") {
      d = `M${a.x + a.w / 2} ${b.y}H${b.x - 8}`;
    } else if (a.col === b.col) {
      d = `M${a.x} ${a.y + a.h / 2}V${b.y - b.h / 2}`;
    } else {
      const x1 = a.x + a.w / 2;
      const x2 = b.x - b.w / 2;
      let bus: number;
      if ((outN.get(a.key) ?? 0) > 1 && (inN.get(b.key) ?? 0) <= 1) bus = x1 + 35;
      else if ((inN.get(b.key) ?? 0) > 2) bus = x2 - 40;
      else bus = x1 + 12 + ((rowOf.get(a.key) ?? 0) % 6) * 8;
      bus = Math.min(Math.max(bus, x1 + 8), x2 - 8);
      d = `M${x1} ${a.y}H${bus}V${b.y}H${x2}`;
    }
    out.push({ key, d, dir, confidence: conf, edges: es, arrow: b.kind === "diamond" ? "none" : forward ? "end" : "start" });
  }
  return { wires: out, skipped };
}

/** The bounding box of everything drawn, for fit-to-view. */
export function bounds(boxes: Box[]): { x1: number; y1: number; x2: number; y2: number } {
  if (!boxes.length) return { x1: -100, y1: -100, x2: 100, y2: 100 };
  return {
    x1: Math.min(...boxes.map((b) => b.x - b.w / 2)),
    y1: Math.min(...boxes.map((b) => b.y - b.h / 2)),
    x2: Math.max(...boxes.map((b) => b.x + b.w / 2)),
    y2: Math.max(...boxes.map((b) => b.y + b.h / 2)),
  };
}
