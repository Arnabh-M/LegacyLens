import { describe, expect, it } from "vitest";

import type { GraphNode, NodeLabel } from "../../api/types";
import { COL_W, ROWS, emptyLayout, fade, placeBand, sortBand } from "./layout";

const node = (id: string, label: NodeLabel, direction: "upstream" | "downstream", hop = 1, risk = 0): GraphNode =>
  ({ id, label, name: id, props: { riskScore: risk }, hop, direction });

const progs = (n: number, dir: "upstream" | "downstream", hop = 1) =>
  Array.from({ length: n }, (_, i) => node(`P${hop}-${dir}-${i}`, "Program", dir, hop, i));

describe("impact layout", () => {
  it("puts downstream to the right and upstream to the left of the start", () => {
    const l = placeBand(emptyLayout("S"), [node("D", "Program", "downstream"), node("U", "Job", "upstream")]);
    expect(l.pos.S).toEqual({ x: 0, y: 0 });
    expect(l.pos.D!.x).toBe(COL_W);
    expect(l.pos.U!.x).toBe(-COL_W);
  });

  it("never moves anything already placed when the next hop arrives", () => {
    const l1 = placeBand(emptyLayout("S"), [...progs(12, "downstream"), ...progs(3, "upstream")]);
    const l2 = placeBand(l1, [...progs(30, "downstream", 2), ...progs(5, "upstream", 2)]);
    const l3 = placeBand(l2, progs(4, "downstream", 3));
    for (const [id, p] of Object.entries(l1.pos)) expect(l3.pos[id]).toEqual(p);
    for (const [id, p] of Object.entries(l2.pos)) expect(l3.pos[id]).toEqual(p);
  });

  it("puts every later hop strictly further out than the earlier ones", () => {
    const l1 = placeBand(emptyLayout("S"), progs(20, "downstream"));
    const l2 = placeBand(l1, progs(7, "downstream", 2));
    const max1 = Math.max(...progs(20, "downstream").map((n) => l1.pos[n.id]!.x));
    const min2 = Math.min(...progs(7, "downstream", 2).map((n) => l2.pos[n.id]!.x));
    expect(min2).toBeGreaterThan(max1);
  });

  it("wraps a big hop into balanced columns of at most ROWS, centred on the start's row", () => {
    const l = placeBand(emptyLayout("S"), progs(30, "downstream"));
    const xs = new Map<number, number[]>();
    for (const n of progs(30, "downstream")) {
      const p = l.pos[n.id]!;
      xs.set(p.x, [...(xs.get(p.x) ?? []), p.y]);
    }
    expect(xs.size).toBe(5); // 30 -> 5 full columns of 6
    for (const ys of xs.values()) {
      expect(ys.length).toBeLessThanOrEqual(ROWS);
      expect(Math.abs(Math.min(...ys) + Math.max(...ys))).toBeLessThan(1e-9); // centred on y=0
    }
  });

  it("never places two nodes on the same spot", () => {
    let l = emptyLayout("S");
    for (let hop = 1; hop <= 4; hop++) l = placeBand(l, [...progs(25, "downstream", hop), ...progs(11, "upstream", hop)]);
    const spots = Object.values(l.pos).map((p) => `${p.x},${p.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it("ignores nodes it has already placed (and duplicates in one batch)", () => {
    const a = node("A", "Program", "downstream");
    const l1 = placeBand(emptyLayout("S"), [a, a]);
    expect(placeBand(l1, [a])).toBe(l1);
  });

  it("groups a band by type, riskiest first", () => {
    const sorted = sortBand([node("T", "Table", "downstream"), node("low", "Program", "downstream", 1, 5),
      node("high", "Program", "downstream", 1, 78), node("C", "Copybook", "downstream")]);
    expect(sorted.map((n) => n.id)).toEqual(["C", "high", "low", "T"]);
  });

  it("fades with distance but never below 0.45", () => {
    expect(fade(0)).toBe(1);
    expect(fade(1)).toBe(1);
    expect(fade(2)).toBeLessThan(fade(1));
    expect(fade(5)).toBeGreaterThanOrEqual(0.45);
    expect(fade(9)).toBe(0.45);
  });
});
