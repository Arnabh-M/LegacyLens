// The current result every lens shows (pure, unit-tested in lenses.test.ts). D-057.
//
// What is on screen decides it: the impact map if one is open, else the answer map, else the
// exploration map. The lenses never fetch the result again; they only look at it differently.

import type {
  AskAnswer, ChangeTag, ChecklistItem, Confidence, GraphEdge, GraphNode, ImpactSummaryEvent,
} from "../../api/types";

export type ResultKind = "impact" | "answer" | "map";

export interface LensResult {
  kind: ResultKind;
  title: string;
  startId: string | null;
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Field impact only: each program's change tag (must change / must test). */
  tags: Record<string, ChecklistItem>;
  running: boolean;
}

export interface ResultInputs {
  impact: {
    params: { startId: string; startName: string; changeType: string; direction: string } | null;
    nodes: Record<string, GraphNode>;
    edges: Record<string, GraphEdge>;
    result: ImpactSummaryEvent | null;
    status: string;
  };
  answer: AskAnswer | null;
  map: { nodes: GraphNode[]; edges: GraphEdge[] };
}

const DIRECTION_TEXT: Record<string, string> = {
  up: "what it depends on", down: "what it affects", both: "both directions",
};

const keep = (n: GraphNode) => n.label !== "System";

export function lensResult({ impact, answer, map }: ResultInputs): LensResult {
  if (impact.params) {
    const p = impact.params;
    const r = impact.result;
    const field = r?.mode === "field" && "checklist" in r;
    return {
      kind: "impact",
      title: field ? `Impact of ${p.startName} · ${p.changeType} change` : `Impact of ${p.startName} · ${DIRECTION_TEXT[p.direction] ?? p.direction}`,
      startId: p.startId,
      nodes: Object.values(impact.nodes).filter(keep),
      edges: Object.values(impact.edges),
      tags: field ? Object.fromEntries(r.checklist.map((c) => [c.id, c])) : {},
      running: impact.status === "running",
    };
  }
  if (answer) {
    return {
      kind: "answer", title: answer.title, startId: answer.anchor?.id ?? null,
      nodes: answer.nodes.filter(keep), edges: answer.edges, tags: {}, running: false,
    };
  }
  return { kind: "map", title: "Exploration map", startId: null, nodes: map.nodes.filter(keep), edges: map.edges, tags: {}, running: false };
}

const RANK: Record<Confidence, number> = { certain: 3, inferred: 2, unresolved: 1 };

const best = (edges: GraphEdge[]): Confidence | null =>
  edges.reduce<Confidence | null>((b, e) => (b === null || RANK[e.confidence] > RANK[b] ? e.confidence : b), null);

/** How sure we are of the link that reached each node: the strongest link to the hop before it
 * (D-063). Nodes without a hop (exploration map) and the start get null. */
export function reachConfidence(nodes: GraphNode[], edges: GraphEdge[]): Record<string, Confidence | null> {
  const hop = new Map(nodes.map((n) => [n.id, n.hop ?? null]));
  const touching = new Map<string, GraphEdge[]>();
  for (const e of edges) for (const id of [e.source, e.target]) touching.set(id, [...(touching.get(id) ?? []), e]);
  const out: Record<string, Confidence | null> = {};
  for (const n of nodes) {
    const h = n.hop;
    if (h === null || h === undefined || h === 0) { out[n.id] = null; continue; }
    const mine = touching.get(n.id) ?? [];
    const back = mine.filter((e) => hop.get(e.source === n.id ? e.target : e.source) === h - 1);
    out[n.id] = best(back.length ? back : mine);
  }
  return out;
}

/** Where an item lives, in one word: its module, table, copybook or program (or area). */
export function whereItLives(n: GraphNode): string | null {
  for (const k of ["module", "table", "copybook", "program"]) {
    const v = n.props[k];
    if (typeof v === "string" && v) return v;
  }
  const d = n.props.domain;
  return (n.label === "Module" || n.label === "Table" || n.label === "Copybook") && typeof d === "string" ? d : null;
}

export const TAG_ORDER: Record<ChangeTag, number> = { must_change: 0, must_test: 1, safe: 2 };

export const riskOf = (n: GraphNode): number | null => (typeof n.props.riskScore === "number" ? n.props.riskScore : null);
