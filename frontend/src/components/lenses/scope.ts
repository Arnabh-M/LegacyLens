// What System Lineage is scoped to (pure, unit-tested in scope.test.ts).
//
// Selecting a program shows that program's own lineage, whatever result (impact, answer, map) is
// open underneath. Clicking something inside its diagram keeps the scope; selecting anything else
// outside it, or clearing the selection, goes back to the open result.

import type { GraphEdge, GraphNode, NodeLabel } from "../../api/types";
import type { LensResult } from "./result";

const PREFIX = "Program:";
/** Structure, not data: paragraphs and the module hierarchy never carry a flow. */
const NOT_DATA = new Set<NodeLabel>(["System", "Domain", "Module", "Paragraph", "Unknown"]);

export function nextScope(current: string | null, selected: string | null, inScope: Set<string>): string | null {
  if (selected === null) return null;
  if (selected.startsWith(PREFIX)) {
    return current && selected !== current && inScope.has(selected) ? current : selected;
  }
  return current && inScope.has(selected) ? current : null;
}

export function programResult(program: GraphNode, nodes: GraphNode[], edges: GraphEdge[]): LensResult {
  const kept = [program, ...nodes.filter((n) => n.id !== program.id && !NOT_DATA.has(n.label))];
  const ids = new Set(kept.map((n) => n.id));
  return {
    kind: "map",
    title: `Lineage of ${program.name}`,
    startId: program.id,
    nodes: kept,
    edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
    tags: {},
    running: false,
  };
}
