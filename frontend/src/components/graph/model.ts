// Pure layout model for the graph lens (no DOM, unit-tested in model.test.ts).
//
// Rules (BUILD_PLAN §4, §13.2):
//  - Expanding a node opens its children *inside* it (a compound node), in a grid centred on where
//    the node was, highest-risk child in the middle.
//  - Nothing is re-laid-out. Siblings that the grown box would cover are pushed straight away from
//    it, just far enough (their arrangement is kept); everything else keeps its exact position.
//  - Never more than NODE_CAP nodes: the oldest expanded group is collapsed first.

import type { GraphNode, NodeLabel } from "../../api/types";
import { LABELS } from "../../theme/labels";

export const NODE_CAP = 150;
export const PAD = 26; // compound padding: must match `padding` in cyStyle.ts
export const LABEL_SPACE = 24; // room for a caption under a leaf / above a compound
const MARGIN = 14; // the safety net only acts on (near-)collisions
const GAP = 40; // space between cells in a group's grid (> MARGIN, so the safety net stays idle)
const STEP = 16;

export interface VNode {
  id: string;
  label: NodeLabel;
  name: string;
  props: Record<string, unknown>;
  parent: string | null;
  x: number;
  y: number;
}

export interface View {
  nodes: Record<string, VNode>;
  expanded: string[]; // oldest first
  truncated: Record<string, { shown: number; total: number }>;
}

export interface Box { x1: number; y1: number; x2: number; y2: number }
export type Offsets = Record<string, { dx: number; dy: number }>;

export const emptyView = (): View => ({ nodes: {}, expanded: [], truncated: {} });

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** Node diameter: business areas and groups by size, programs by change risk. */
export function leafSize(n: Pick<VNode, "label" | "props">): number {
  switch (n.label) {
    case "Domain": return 64 + Math.min(num(n.props.programCount), 60) * 0.7;
    case "Module": return 46 + Math.min(num(n.props.programCount), 30) * 0.8;
    case "Program": return 34 + num(n.props.riskScore) * 0.32;
    default: return LABELS[n.label].size;
  }
}

const labelWidth = (n: Pick<VNode, "name">) => n.name.length * 7.4 + 10;

export function childrenOf(v: View, id: string | null): VNode[] {
  return Object.values(v.nodes).filter((n) => n.parent === id);
}

export function isCompound(v: View, id: string): boolean {
  return Object.values(v.nodes).some((n) => n.parent === id);
}

/** A node that must exist (internal invariant). */
export function at(v: View, id: string): VNode {
  const n = v.nodes[id];
  if (!n) throw new Error(`Not on the map: ${id}`);
  return n;
}

export function box(v: View, id: string): Box {
  const n = at(v, id);
  const kids = childrenOf(v, id);
  if (kids.length === 0) {
    const s = leafSize(n);
    const w = Math.max(s, labelWidth(n));
    return { x1: n.x - w / 2, x2: n.x + w / 2, y1: n.y - s / 2, y2: n.y + s / 2 + LABEL_SPACE };
  }
  const b = kids.map((k) => box(v, k.id)).reduce(union);
  return { x1: b.x1 - PAD, x2: b.x2 + PAD, y1: b.y1 - PAD - LABEL_SPACE, y2: b.y2 + PAD };
}

const union = (a: Box, b: Box): Box => ({
  x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1),
  x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2),
});

export const center = (b: Box) => ({ x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2 });

export function overlaps(a: Box, b: Box, margin = MARGIN): boolean {
  return a.x1 < b.x2 + margin && b.x1 < a.x2 + margin && a.y1 < b.y2 + margin && b.y1 < a.y2 + margin;
}

export function ancestors(v: View, id: string): string[] {
  const out: string[] = [];
  for (let p = v.nodes[id]?.parent ?? null; p; p = v.nodes[p]?.parent ?? null) out.push(p);
  return out;
}

export function descendants(v: View, id: string): string[] {
  const out: string[] = [];
  const walk = (pid: string) => childrenOf(v, pid).forEach((k) => { out.push(k.id); walk(k.id); });
  walk(id);
  return out;
}

function shift(v: View, id: string, dx: number, dy: number): void {
  for (const k of [id, ...descendants(v, id)]) {
    const n = at(v, k);
    v.nodes[k] = { ...n, x: n.x + dx, y: n.y + dy };
  }
}

/** Boxes of `id` and of every group around it, taken just before a change. */
export function chainBoxes(v: View, id: string): Record<string, Box> {
  return Object.fromEntries([id, ...ancestors(v, id)].filter((k) => v.nodes[k]).map((k) => [k, box(v, k)]));
}

/**
 * Insert (or give back) the space a box gained (or lost), like inserting rows and columns:
 * siblings to its right move right by what it grew on the right, those below move down, etc.
 * The arrangement is kept, and growing then shrinking the same box restores every position.
 */
function insertSpace(v: View, cur: string, b0: Box, b1: Box): void {
  // Sides are judged from anchor positions (which opening/closing never changes), not box
  // centres, so growing and then shrinking classify every sibling the same way.
  const c0 = { x: at(v, cur).x, y: at(v, cur).y };
  const g = { r: b1.x2 - b0.x2, l: b0.x1 - b1.x1, d: b1.y2 - b0.y2, u: b0.y1 - b1.y1 };
  const sibs = childrenOf(v, at(v, cur).parent).filter((s) => s.id !== cur)
    .map((s) => ({ id: s.id, c: { x: s.x, y: s.y } }));
  for (const s of sibs) {
    const dx = s.c.x > c0.x + 0.5 ? g.r : s.c.x < c0.x - 0.5 ? -g.l : 0;
    const dy = s.c.y > c0.y + 0.5 ? g.d : s.c.y < c0.y - 0.5 ? -g.u : 0;
    if (dx || dy) shift(v, s.id, dx, dy);
  }
}

/**
 * After `startId` changed size: insert/give back space at each level up the tree (using the
 * boxes from before the change), then, as a safety net, push any sibling still covered straight
 * away from it.
 */
export function makeRoom(v: View, startId: string, before: Record<string, Box> = {}): void {
  for (let cur: string | null = startId; cur; cur = v.nodes[cur]?.parent ?? null) {
    const b0 = before[cur];
    if (b0) insertSpace(v, cur, b0, box(v, cur));
    const origin = center(box(v, cur));
    const parent = at(v, cur).parent;
    const obstacles = [cur];
    const sibs = childrenOf(v, parent).filter((s) => s.id !== cur)
      .map((s) => ({ id: s.id, c: center(box(v, s.id)) }))
      .sort((a, b) => dist(a.c, origin) - dist(b.c, origin) || a.id.localeCompare(b.id));
    for (const s of sibs) {
      const hit = () => obstacles.some((o) => overlaps(box(v, s.id), box(v, o)));
      if (!hit()) continue;
      let dx = s.c.x - origin.x;
      let dy = s.c.y - origin.y;
      const len = Math.hypot(dx, dy);
      [dx, dy] = len < 1 ? [1, 0] : [dx / len, dy / len];
      for (let i = 0; i < 500 && hit(); i++) shift(v, s.id, dx * STEP, dy * STEP);
      obstacles.push(s.id);
    }
  }
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y);

/** Grid around `c`, wider than tall, cells nearest the centre get the riskiest children. */
export function gridPlace(c: { x: number; y: number }, kids: VNode[]): Record<string, { x: number; y: number }> {
  const sorted = [...kids].sort((a, b) =>
    num(b.props.riskScore) - num(a.props.riskScore) || a.name.localeCompare(b.name));
  const cellW = Math.max(...kids.map((k) => Math.max(leafSize(k), labelWidth(k)))) + GAP;
  const cellH = Math.max(...kids.map(leafSize)) + LABEL_SPACE + GAP;
  const n = kids.length;
  const cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt((1.6 * n * cellH) / cellW))));
  const rows = Math.ceil(n / cols);
  const cells: { x: number; y: number; d: number; i: number }[] = [];
  for (let r = 0; r < rows; r++)
    for (let col = 0; col < cols; col++) {
      const x = c.x + (col - (cols - 1) / 2) * cellW;
      const y = c.y + (r - (rows - 1) / 2) * cellH;
      cells.push({ x, y, d: Math.hypot((x - c.x) / cellW, (y - c.y) / cellH), i: cells.length });
    }
  cells.sort((a, b) => a.d - b.d || a.i - b.i);
  return Object.fromEntries(sorted.map((k, i) => [k.id, { x: cells[i]!.x, y: cells[i]!.y }]));
}

const toV = (g: GraphNode, parent: string | null, x = 0, y = 0): VNode =>
  ({ id: g.id, label: g.label, name: g.name, props: g.props, parent, x, y });

/** Start view: top-level nodes at the given positions. */
export function overviewView(nodes: GraphNode[], pos: Record<string, { x: number; y: number }>): View {
  const v = emptyView();
  nodes.forEach((g, i) => {
    const p = pos[g.id] ?? { x: Math.cos(i) * 300, y: Math.sin(i) * 300 };
    v.nodes[g.id] = toV(g, null, p.x, p.y);
  });
  return v;
}

const clone = (v: View): View =>
  ({ nodes: { ...v.nodes }, expanded: [...v.expanded], truncated: { ...v.truncated } });

/** Collapse `id`: its descendants leave, it sits at the centre of the box it had. */
export function collapse(v0: View, id: string, offsets?: Offsets): View {
  let v = clone(v0);
  if (!v.nodes[id] || !isCompound(v, id)) return v;
  // Close open groups inside it first, deepest first, so each gives its space back.
  const inner = descendants(v, id).filter((d) => isCompound(v, d))
    .sort((a, b) => ancestors(v, b).length - ancestors(v, a).length);
  for (const d of inner) v = collapse(v, d, offsets);
  const before = chainBoxes(v, id);
  // An open group keeps the position it was opened at (moved only along with its whole box),
  // so closing it puts it back exactly there.
  const c = { x: at(v, id).x, y: at(v, id).y };
  if (offsets) for (const k of childrenOf(v, id)) offsets[k.id] = { dx: k.x - c.x, dy: k.y - c.y };
  const gone = new Set(descendants(v, id));
  for (const d of gone) { delete v.nodes[d]; delete v.truncated[d]; }
  delete v.truncated[id];
  v.expanded = v.expanded.filter((e) => e !== id && !gone.has(e));
  v.nodes[id] = { ...at(v, id), x: c.x, y: c.y };
  makeRoom(v, id, before); // give the space back
  return v;
}

/** Collapse the oldest groups (never `protect`) until `incoming` more nodes fit. */
export function enforceCap(v0: View, incoming: number, protect: Set<string>, offsets?: Offsets) {
  let v = v0;
  const collapsed: string[] = [];
  while (Object.keys(v.nodes).length + incoming > NODE_CAP) {
    const victim = v.expanded.find((e) => !protect.has(e));
    if (!victim) break;
    collapsed.push(at(v, victim).name);
    v = collapse(v, victim, offsets);
  }
  return { view: v, collapsed, room: Math.max(0, NODE_CAP - Object.keys(v.nodes).length) };
}

/** Open `parentId` with `kids` inside it. Returns the new view and what had to be collapsed. */
export function expandInto(
  v0: View, parentId: string, kids: GraphNode[], total: number, offsets: Offsets = {},
): { view: View; collapsed: string[]; shown: number } {
  if (!v0.nodes[parentId]) return { view: v0, collapsed: [], shown: 0 };
  const protect = new Set([parentId, ...ancestors(v0, parentId)]);
  const fresh = kids.filter((k) => !v0.nodes[k.id]);
  const capped = enforceCap(v0, fresh.length, protect, offsets);
  const v = clone(capped.view);
  const room = capped.room;
  const keep = new Set(fresh.slice(0, room).map((k) => k.id));
  const chosen = kids.filter((k) => keep.has(k.id) || v.nodes[k.id]);

  const p = at(v, parentId);
  const before = chainBoxes(v, parentId);
  const c = isCompound(v, parentId) ? center(box(v, parentId)) : { x: p.x, y: p.y };
  const vk = chosen.map((k) => toV(k, parentId));
  const allCached = vk.length > 0 && vk.every((k) => offsets[k.id]);
  const pos = allCached
    ? Object.fromEntries(vk.map((k) => [k.id, { x: c.x + offsets[k.id]!.dx, y: c.y + offsets[k.id]!.dy }]))
    : gridPlace(c, vk);
  for (const k of vk) {
    const existing = v.nodes[k.id];
    if (existing) { // already on screen (e.g. shown as a neighbour): move it, with its subtree, inside
      const to = pos[k.id]!;
      shift(v, k.id, to.x - existing.x, to.y - existing.y);
      v.nodes[k.id] = { ...at(v, k.id), parent: parentId };
    } else {
      v.nodes[k.id] = { ...k, ...pos[k.id] };
    }
  }
  v.expanded = [...v.expanded.filter((e) => e !== parentId), parentId];
  if (chosen.length < total) v.truncated[parentId] = { shown: chosen.length, total };
  else delete v.truncated[parentId];
  makeRoom(v, parentId, before);
  return { view: v, collapsed: capped.collapsed, shown: chosen.length };
}

/** Where a node really belongs (Program → its Module, ...), used to nest neighbours honestly. */
export function structuralParent(g: Pick<GraphNode, "label" | "props">): string | null {
  const p = g.props;
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : null);
  switch (g.label) {
    case "Module": return s("domain") && `Domain:${s("domain")}`;
    case "Program": return s("module") && `Module:${s("module")}`;
    case "Paragraph": return s("program") && `Program:${s("program")}`;
    case "Column": return s("table") && `Table:${s("table")}`;
    case "Field": return s("copybook") && `Copybook:${s("copybook")}`;
    default: return null;
  }
}

/**
 * Add loose nodes (neighbours, unresolved "?" targets) next to an anchor without moving anything
 * that is already there. A node goes inside its real parent group when that group is open;
 * an unresolved target sits beside its caller; anything else floats at the top level.
 */
export function addNear(v0: View, items: { node: GraphNode; anchor: string }[]): { view: View; added: number } {
  const fresh = items.filter((it, i) =>
    !v0.nodes[it.node.id] && items.findIndex((o) => o.node.id === it.node.id) === i);
  const protect = new Set(fresh.flatMap((it) => [it.anchor, ...ancestors(v0, it.anchor)]));
  const { view: capped, room } = enforceCap(v0, fresh.length, protect);
  const v = clone(capped);
  let added = 0;
  for (const { node, anchor } of fresh.slice(0, room)) {
    if (!v.nodes[anchor]) continue;
    const sp = structuralParent(node);
    const container = sp && v.nodes[sp] && isCompound(v, sp) ? sp
      : node.label === "Unknown" ? v.nodes[anchor].parent : null;
    // Search outward from whatever, inside `container`, holds the anchor (or the container itself).
    let around: Box;
    if (container && !ancestors(v, anchor).includes(container) && container !== v.nodes[anchor].parent) {
      around = box(v, container);
    } else {
      let a = anchor;
      while (at(v, a).parent !== container && at(v, a).parent) a = at(v, a).parent!;
      around = box(v, a);
    }
    const spot = freeSpot(v, container, center(around), toV(node, container), around);
    const before = container ? chainBoxes(v, container) : {};
    v.nodes[node.id] = { ...toV(node, container), ...spot };
    if (container) makeRoom(v, node.id, before);
    added++;
  }
  return { view: v, added };
}

function freeSpot(v: View, container: string | null, c: { x: number; y: number }, n: VNode, around: Box) {
  const sibs = childrenOf(v, container).map((s) => box(v, s.id));
  const base = Math.max(around.x2 - around.x1, around.y2 - around.y1) / 2;
  for (let ring = 0; ring < 40; ring++) {
    const r = base + 70 + ring * 60;
    const k = 10 + ring * 4;
    for (let i = 0; i < k; i++) {
      const t = (i / k) * Math.PI * 2 + ring * 0.37;
      const cand = { ...n, x: c.x + Math.cos(t) * r, y: c.y + Math.sin(t) * r };
      const tmp: View = { nodes: { [n.id]: cand }, expanded: [], truncated: {} };
      if (!sibs.some((b) => overlaps(box(tmp, n.id), b, 18))) return { x: cand.x, y: cand.y };
    }
  }
  return { x: c.x + base + 80, y: c.y };
}
