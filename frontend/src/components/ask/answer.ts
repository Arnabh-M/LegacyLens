// Pure helpers for the answer map (unit-tested in answer.test.ts).

import type { AskAnswer, AskResponse, GraphEdge, GraphNode } from "../../api/types";
import { emptyLayout, placeBand, type ImpactLayout } from "../impact/layout";

export interface AnswerMap {
  startId: string;
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
  layout: ImpactLayout;
}

/** The anchor in the middle, then one band per hop, nearest first (so nothing overlaps and
 * the reading order matches the list). */
export function answerMap(a: AskAnswer): AnswerMap {
  const startId = a.anchor?.id ?? a.nodes[0]?.id ?? "";
  const nodes = Object.fromEntries(a.nodes.map((n) => [n.id, n]));
  const edges = Object.fromEntries(a.edges.map((e) => [e.id, e]));
  let layout = emptyLayout(startId);
  const hops = [...new Set(a.nodes.filter((n) => n.id !== startId).map((n) => n.hop ?? 1))].sort((x, y) => x - y);
  for (const h of hops) layout = placeBand(layout, a.nodes.filter((n) => n.id !== startId && (n.hop ?? 1) === h));
  return { startId, nodes, edges, layout };
}

/** What the impact map needs to start, when a question is answered by the impact engine. */
export function impactStart(card: AskResponse): { node: Pick<GraphNode, "id" | "label" | "name">; changeType?: string; newPic?: string } | null {
  const id = card.params.id;
  const e = card.matchedEntities.find((m) => m.id === id);
  if (typeof id !== "string" || !e) return null;
  const change = card.params.change;
  const pic = card.params.newPic;
  return {
    node: { id, label: e.label, name: e.name },
    ...(typeof change === "string" ? { changeType: change } : {}),
    ...(typeof pic === "string" && pic ? { newPic: pic } : {}),
  };
}

/** The sentence under the Run button when the card can't run on its own. */
export function waitingReason(card: AskResponse): string | null {
  if (card.source === "none") return null;
  if (card.ambiguities.length) return "Pick which one you meant, above.";
  if (!card.autoRun) return "Check that this is what you meant, then press Run.";
  return null;
}
