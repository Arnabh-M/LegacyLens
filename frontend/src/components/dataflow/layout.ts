// Deterministic left-to-right layout for a data-flow trace (pure; unit-tested). The root sits in
// column 0, where values come from goes left by hop distance, where they go goes right. No force
// layout: the same trace always draws the same way.

import { edgeDirections, type EdgeDir } from "./model";
import type { DfEdge, DfTrace } from "./types";

export const BOX_W = 214;
export const BOX_H = 48;
export const COL_GAP = 330;
export const ROW_GAP = 84;

export interface DfBox {
  id: string;
  col: number;
  row: number;
  x: number; // centre
  y: number; // centre
}

export interface DfWire {
  edge: DfEdge;
  dir: EdgeDir;
  d: string;
  /** Where the operation · line label sits (the curve's midpoint). */
  lx: number;
  ly: number;
}

export interface DfLayout {
  boxes: DfBox[];
  byId: Map<string, DfBox>;
  wires: DfWire[];
  cols: number[];
  bounds: { x1: number; y1: number; x2: number; y2: number };
}

type Graph = Map<string, string[]>;

function bfs(start: string, next: Graph): Map<string, number> {
  const dist = new Map<string, number>([[start, 0]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const n of next.get(cur) ?? []) {
      if (dist.has(n)) continue;
      dist.set(n, dist.get(cur)! + 1);
      queue.push(n);
    }
  }
  return dist;
}

const push = (g: Graph, a: string, b: string) => { const l = g.get(a); if (l) l.push(b); else g.set(a, [b]); };

/** Column per variable: up hops negative, down hops positive, root 0; nearer side wins, ties go up. */
export function columnsOf(trace: Pick<DfTrace, "root" | "nodes" | "edges" | "paths">): Map<string, number> {
  const root = trace.root?.id;
  const cols = new Map<string, number>();
  if (!root) return cols;
  const dirs = edgeDirections(trace);
  const up: Graph = new Map();
  const down: Graph = new Map();
  for (const e of trace.edges) {
    if (e.source === e.target) continue;
    const d = dirs.get(e.id) ?? "both";
    if (d !== "down") push(up, e.target, e.source);
    if (d !== "up") push(down, e.source, e.target);
  }
  const ups = bfs(root, up);
  const downs = bfs(root, down);
  for (const n of trace.nodes) {
    if (n.id === root) { cols.set(n.id, 0); continue; }
    const u = ups.get(n.id);
    const w = downs.get(n.id);
    if (u !== undefined && (w === undefined || u <= w)) cols.set(n.id, -u);
    else if (w !== undefined) cols.set(n.id, w);
    else cols.set(n.id, 1); // not reachable from the root (should not happen): keep it visible
  }
  cols.set(root, 0);
  return cols;
}

function cubic(p0: number, p1: number, p2: number, p3: number) {
  return (p0 + 3 * p1 + 3 * p2 + p3) / 8; // the point at t = 0.5
}

export function layoutTrace(trace: Pick<DfTrace, "root" | "nodes" | "edges" | "paths">): DfLayout {
  const cols = columnsOf(trace);
  const names = new Map(trace.nodes.map((n) => [n.id, n.name]));
  const neighbours: Graph = new Map();
  for (const e of trace.edges) { push(neighbours, e.source, e.target); push(neighbours, e.target, e.source); }

  // Rows: work outwards from the root; order each column by the mean row of its neighbours in the
  // column next to it (fewer crossings), then by name, then by id (always the same order).
  const byCol = new Map<number, string[]>();
  for (const [id, c] of cols) { const l = byCol.get(c); if (l) l.push(id); else byCol.set(c, [id]); }
  const colList = [...byCol.keys()].sort((a, b) => a - b);
  const rowOf = new Map<string, number>();
  const order = [0, ...colList.filter((c) => c < 0).sort((a, b) => b - a), ...colList.filter((c) => c > 0).sort((a, b) => a - b)];
  for (const c of order) {
    const ids = byCol.get(c) ?? [];
    const inner = c < 0 ? c + 1 : c - 1;
    const score = (id: string) => {
      const rows = (neighbours.get(id) ?? []).filter((n) => cols.get(n) === inner && rowOf.has(n)).map((n) => rowOf.get(n)!);
      return rows.length ? rows.reduce((a, b) => a + b, 0) / rows.length : 0;
    };
    const sorted = [...ids].sort((a, b) => score(a) - score(b) || (names.get(a) ?? "").localeCompare(names.get(b) ?? "") || a.localeCompare(b));
    sorted.forEach((id, i) => rowOf.set(id, i - (sorted.length - 1) / 2));
  }

  const boxes: DfBox[] = [...cols].map(([id, col]) => ({ id, col, row: rowOf.get(id) ?? 0, x: col * COL_GAP, y: (rowOf.get(id) ?? 0) * ROW_GAP }));
  boxes.sort((a, b) => a.col - b.col || a.row - b.row);
  const byId = new Map(boxes.map((b) => [b.id, b]));

  // Ports: spread the wires that leave or enter one box so two inputs never share an arrowhead.
  const outs = new Map<string, DfEdge[]>();
  const ins = new Map<string, DfEdge[]>();
  for (const e of trace.edges) {
    if (!byId.has(e.source) || !byId.has(e.target)) continue;
    (outs.get(e.source) ?? outs.set(e.source, []).get(e.source)!).push(e);
    (ins.get(e.target) ?? ins.set(e.target, []).get(e.target)!).push(e);
  }
  const yOf = (id: string) => byId.get(id)?.y ?? 0;
  for (const l of outs.values()) l.sort((a, b) => yOf(a.target) - yOf(b.target) || a.id.localeCompare(b.id));
  for (const l of ins.values()) l.sort((a, b) => yOf(a.source) - yOf(b.source) || a.id.localeCompare(b.id));
  const port = (list: DfEdge[] | undefined, e: DfEdge) => {
    if (!list || list.length < 2) return 0;
    const i = list.indexOf(e);
    const step = Math.min(12, (BOX_H - 12) / (list.length - 1));
    return (i - (list.length - 1) / 2) * step;
  };
  // Several statements between the same pair: bow them apart so each label stays readable.
  const pairs = new Map<string, DfEdge[]>();
  for (const e of trace.edges) (pairs.get(`${e.source}>${e.target}`) ?? pairs.set(`${e.source}>${e.target}`, []).get(`${e.source}>${e.target}`)!).push(e);

  const dirs = edgeDirections(trace);
  const wires: DfWire[] = [];
  for (const e of trace.edges) {
    const s = byId.get(e.source);
    const t = byId.get(e.target);
    if (!s || !t) continue;
    const dir = dirs.get(e.id) ?? "both";
    const group = pairs.get(`${e.source}>${e.target}`)!;
    const bow = (group.indexOf(e) - (group.length - 1) / 2) * 26;
    let d: string, lx: number, ly: number;
    if (s === t) {
      const k = group.indexOf(e) * 14;
      const x1 = s.x + BOX_W / 4, x2 = s.x - BOX_W / 4, y = s.y - BOX_H / 2, h = 46 + k;
      d = `M${x1} ${y}C${x1} ${y - h} ${x2} ${y - h} ${x2} ${y}`;
      lx = s.x; ly = y - h * 0.75;
    } else if (s.col < t.col) {
      const x1 = s.x + BOX_W / 2, y1 = s.y + port(outs.get(s.id), e);
      const x2 = t.x - BOX_W / 2, y2 = t.y + port(ins.get(t.id), e);
      const dx = Math.max(40, (x2 - x1) / 2);
      d = `M${x1} ${y1}C${x1 + dx} ${y1 + bow} ${x2 - dx} ${y2 + bow} ${x2} ${y2}`;
      lx = cubic(x1, x1 + dx, x2 - dx, x2); ly = cubic(y1, y1 + bow, y2 + bow, y2);
    } else if (s.col === t.col) {
      // Same column: bulge out to the right, away from the boxes.
      const x = s.x + BOX_W / 2, y1 = s.y, y2 = t.y, out = 70 + Math.abs(bow);
      d = `M${x} ${y1}C${x + out} ${y1} ${x + out} ${y2} ${x} ${y2}`;
      lx = cubic(x, x + out, x + out, x); ly = (y1 + y2) / 2;
    } else {
      // Backwards (a loop in the code): go under the boxes, from bottom to bottom.
      const y1 = s.y + BOX_H / 2, y2 = t.y + BOX_H / 2, low = Math.max(y1, y2) + 60 + Math.abs(bow);
      d = `M${s.x} ${y1}C${s.x} ${low} ${t.x} ${low} ${t.x} ${y2}`;
      lx = (s.x + t.x) / 2; ly = cubic(y1, low, low, y2);
    }
    wires.push({ edge: e, dir, d, lx, ly });
  }

  const xs = boxes.flatMap((b) => [b.x - BOX_W / 2, b.x + BOX_W / 2]).concat(wires.map((w) => w.lx));
  const ys = boxes.flatMap((b) => [b.y - BOX_H / 2, b.y + BOX_H / 2]).concat(wires.map((w) => w.ly));
  const bounds = xs.length
    ? { x1: Math.min(...xs) - 30, y1: Math.min(...ys) - 70, x2: Math.max(...xs) + 30, y2: Math.max(...ys) + 40 }
    : { x1: -100, y1: -100, x2: 100, y2: 100 };
  return { boxes, byId, wires, cols: colList, bounds };
}
