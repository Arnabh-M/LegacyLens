// Composes the pure layout steps into one drawing (used by SchematicMap; unit-tested).

import type { GraphEdge, GraphNode, UnresolvedCall } from "../../../api/types";
import {
  foldColumns, geometry, includeOnly, modeOf, place, wires,
  type Geometry, type Mode, type Placement, type Wire,
} from "./columns";

export interface DrawingInput {
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
  startId: string;
  unresolved: UnresolvedCall[];
  expanded: ReadonlySet<string>;
  hidden: (n: GraphNode) => boolean;
  hiddenEdge: (e: GraphEdge) => boolean;
}

export interface Drawing {
  mode: Mode;
  placement: Placement;
  geo: Geometry;
  wires: Wire[];
  /** Links that span more than one column (still counted everywhere else, e.g. the honesty meter). */
  skipped: number;
  letters: Record<string, string>;
  colName: Record<string, string>;
}

/** A, B, C… for each unresolved target, in the order of the "What we could not resolve" list. */
export function unresolvedLetters(unresolved: UnresolvedCall[], edges: Record<string, GraphEdge>): Record<string, string> {
  const out: Record<string, string> = {};
  unresolved.forEach((u, i) => {
    const e = edges[u.edgeId];
    if (e) out[e.target] = String.fromCharCode(65 + (i % 26));
  });
  return out;
}

export function draw(input: DrawingInput, prev: Placement | null): Drawing {
  const { nodes, startId } = input;
  const all = Object.values(input.edges);
  const mode = modeOf(nodes[startId]);
  const base = prev && prev.startId === startId ? prev : { startId, rows: { 0: [startId] }, at: { [startId]: 0 } };
  const placement = place(base, nodes, all, mode);
  const { owner, colName, folded } = foldColumns(nodes, all);
  const letters = unresolvedLetters(input.unresolved, input.edges);
  const unknownFrom: Record<string, string> = {};
  for (const e of all) if (e.confidence === "unresolved" && nodes[e.target]?.label === "Unknown") unknownFrom[e.target] = e.source;
  const geo = geometry(placement, nodes, {
    expanded: input.expanded,
    inclOnly: mode === "field" ? includeOnly(nodes, all, startId) : new Set(),
    letters, unknownFrom, hidden: input.hidden, folded,
  });
  const w = wires(geo, all.filter((e) => !input.hiddenEdge(e)), mode, owner);
  return { mode, placement, geo, wires: w.wires, skipped: w.skipped, letters, colName };
}
