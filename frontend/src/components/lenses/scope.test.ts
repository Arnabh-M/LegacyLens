import { describe, expect, it } from "vitest";

import type { GraphEdge, GraphNode, NodeLabel } from "../../api/types";
import { buildFlow } from "./lineage";
import { nextScope, programResult } from "./scope";

const node = (label: NodeLabel, name: string): GraphNode => ({ id: `${label}:${name}`, label, name, props: {} });
const edge = (type: string, source: GraphNode, target: GraphNode): GraphEdge =>
  ({ id: `${type}${source.id}${target.id}`, type, source: source.id, target: target.id, confidence: "certain", evidence: "", props: {} });

const none = new Set<string>();

describe("nextScope", () => {
  it("follows the selected program", () => {
    expect(nextScope(null, "Program:A", none)).toBe("Program:A");
    expect(nextScope("Program:A", "Program:B", none)).toBe("Program:B");
  });
  it("keeps the scope when clicking inside its diagram", () => {
    const inScope = new Set(["Program:A", "Table:T", "Program:B"]);
    expect(nextScope("Program:A", "Table:T", inScope)).toBe("Program:A");
    expect(nextScope("Program:A", "Program:B", inScope)).toBe("Program:A");
  });
  it("lets go on clearing or selecting something unrelated", () => {
    expect(nextScope("Program:A", null, none)).toBeNull();
    expect(nextScope("Program:A", "Field:X", none)).toBeNull();
  });
});

describe("programResult", () => {
  it("draws only the chosen program's data links", () => {
    const p = node("Program", "A");
    const table = node("Table", "T");
    const para = node("Paragraph", "P");
    const r = programResult(p, [table, para], [edge("READS", p, table), edge("CONTAINS", p, para)]);
    expect(r.nodes.map((n) => n.name)).toEqual(["A", "T"]);
    expect(buildFlow(r).links).toEqual([{ source: p.id, target: table.id, kind: "reads", value: 1 }]);
  });
});
