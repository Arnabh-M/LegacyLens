import { describe, expect, it } from "vitest";

import type { GraphEdge, GraphNode, UnresolvedCall } from "../../../api/types";
import { draw, type DrawingInput } from "./drawing";
import fixture from "./fixtures/custAcctNo.json";

// The real CUST-ACCT-NO field-impact stream (depth 3, both directions), captured from the demo database.
const START = "Field:CUST-ACCT-NO";

function input(hops = fixture.hops.length, expanded: string[] = []): DrawingInput {
  const nodes: Record<string, GraphNode> = { [START]: fixture.start as GraphNode };
  const edges: Record<string, GraphEdge> = {};
  const add = (ns: unknown[], es: unknown[]) => {
    for (const n of ns as GraphNode[]) nodes[n.id] = n;
    for (const e of es as GraphEdge[]) edges[e.id] = e;
  };
  fixture.hops.slice(0, hops).forEach((h) => add(h.nodes, h.edges));
  if (hops === fixture.hops.length && fixture.unresolved) add(fixture.unresolved.nodes, fixture.unresolved.edges);
  return {
    nodes, edges, startId: START, expanded: new Set(expanded),
    unresolved: hops === fixture.hops.length ? (fixture.unresolved?.unresolved as UnresolvedCall[]) : [],
    hidden: () => false, hiddenEdge: () => false,
  };
}

const where = (d: ReturnType<typeof draw>) => Object.fromEntries(d.geo.boxes.map((b) => [b.key, [b.x, b.y]]));

describe("schematic column layout: the CUST-ACCT-NO reference drawing", () => {
  const d = draw(input(), null);
  const col = (c: number) => d.geo.boxes.filter((b) => b.col === c);

  it("is a field drawing with the five reference columns", () => {
    expect(d.mode).toBe("field");
    expect(d.geo.cols).toEqual([-2, -1, 0, 1, 2]);
  });

  it("shows 8 programs, a +17 cluster and a '5 only include' chip", () => {
    const programs = col(-1);
    expect(programs.filter((b) => b.kind === "node")).toHaveLength(8);
    expect(programs.find((b) => b.kind === "cluster")?.count).toBe(17);
    expect(programs.find((b) => b.kind === "chip")?.count).toBe(5);
  });

  it("shows 3 tables (columns folded in), 3 rules + 3 more, and 2 lettered diamonds", () => {
    expect(col(1).filter((b) => b.kind === "node")).toHaveLength(3);
    expect(Object.keys(d.colName)).toHaveLength(3);
    expect(col(2).filter((b) => b.kind === "node")).toHaveLength(3);
    expect(col(2).find((b) => b.kind === "cluster")?.count).toBe(3);
    const diamonds = d.geo.boxes.filter((b) => b.kind === "diamond");
    expect(diamonds.map((b) => b.letter).sort()).toEqual(["A", "B"]);
  });

  it("has the copybook above the field, and every wire is orthogonal", () => {
    const field = d.geo.boxes.find((b) => b.key === START)!;
    const cpy = col(0).find((b) => b.id === "Copybook:CUSTREC")!;
    expect(cpy.y).toBeLessThan(field.y);
    for (const w of d.wires) expect(w.d).toMatch(/^M[-\d. ]+([HV][-\d.]+)+$/);
  });

  it("never moves anything: identical after re-drawing, streaming hop by hop, and expanding a cluster", () => {
    const again = draw(input(), d.placement);
    expect(where(again)).toEqual(where(d));
    // Streamed: hop 1, then 2, then 3 + unresolved. Everything drawn earlier keeps its place.
    let prev = draw(input(1), null);
    for (let h = 2; h <= fixture.hops.length; h++) {
      const next = draw(input(h), prev.placement);
      const before = where(prev);
      const after = where(next);
      for (const [k, p] of Object.entries(before)) if (!/^(cluster|chip|Column:)/.test(k)) expect(after[k], k).toEqual(p);
      prev = next;
    }
    // Columns that arrived before their table are folded into it once the table is drawn.
    expect(prev.geo.boxes.filter((b) => b.id?.startsWith("Column:"))).toHaveLength(0);
    const open = draw(input(fixture.hops.length, ["cluster:-1"]), d.placement);
    const after = where(open);
    for (const b of d.geo.boxes) if (b.kind === "node") expect(after[b.key], b.key).toEqual([b.x, b.y]);
    expect(open.geo.boxes.filter((b) => b.col === -1 && b.kind === "node")).toHaveLength(25);
  });
});
