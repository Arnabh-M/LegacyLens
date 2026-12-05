import { describe, expect, it } from "vitest";

import type { GraphNode, NodeLabel } from "../../api/types";
import {
  NODE_CAP, addNear, at, box, collapse, expandInto, overlaps, overviewView, type Offsets, type View,
} from "./model";

const g = (label: NodeLabel, name: string, props: Record<string, unknown> = {}): GraphNode =>
  ({ id: `${label}:${name}`, label, name, props });

const domains = ["ACCOUNTS", "CARDS", "KYC", "LOANS", "PAYMENTS", "REPORTING", "TREASURY"]
  .map((d) => g("Domain", d, { programCount: 40 }));
// The seven bubbles laid out on a wide ring, like the overview.
const ring = Object.fromEntries(domains.map((d, i) =>
  [d.id, { x: Math.round(Math.cos((i / 7) * 2 * Math.PI) * 420), y: Math.round(Math.sin((i / 7) * 2 * Math.PI) * 300) }]));
const start = () => overviewView(domains, ring);
const kids = (prefix: string, n: number, label: NodeLabel = "Module") =>
  Array.from({ length: n }, (_, i) => g(label, `${prefix}-${String(i).padStart(2, "0")}`, { riskScore: i * 3 }));
const pos = (v: View) => Object.fromEntries(Object.values(v.nodes).map((n) => [n.id, [n.x, n.y]]));
const leaves = (v: View) => Object.values(v.nodes).filter((n) => !Object.values(v.nodes).some((k) => k.parent === n.id));

function noSiblingOverlap(v: View) {
  const byParent = new Map<string | null, string[]>();
  for (const n of Object.values(v.nodes)) byParent.set(n.parent, [...(byParent.get(n.parent) ?? []), n.id]);
  for (const ids of byParent.values())
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++)
        expect(overlaps(box(v, ids[i]!), box(v, ids[j]!), 0), `${ids[i]} vs ${ids[j]}`).toBe(false);
}

describe("expand: opens in place, never reshuffles", () => {
  it("places children inside the parent, centred where the parent was", () => {
    const { view } = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 4), 4);
    const b = box(view, "Domain:ACCOUNTS");
    const p = ring["Domain:ACCOUNTS"]!;
    expect((b.x1 + b.x2) / 2).toBeCloseTo(p.x, 0);
    for (const k of kids("ACC", 4)) expect(at(view, k.id).parent).toBe("Domain:ACCOUNTS");
    noSiblingOverlap(view);
  });

  it("the riskiest child sits in the middle", () => {
    const { view } = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 9), 9);
    const c = ring["Domain:ACCOUNTS"]!;
    const d = (id: string) => Math.hypot(at(view, id).x - c.x, at(view, id).y - c.y);
    const top = d("Module:ACC-08"); // riskScore 24, the highest
    for (const k of kids("ACC", 9)) expect(top).toBeLessThanOrEqual(d(k.id));
  });

  it("keeps the arrangement: left/right and above/below order between areas never changes", () => {
    let v = start();
    v = expandInto(v, "Domain:ACCOUNTS", kids("ACC", 4), 4).view;
    v = expandInto(v, "Module:ACC-03", kids("PRG", 14, "Program"), 14).view;
    const sign = (n: number) => (Math.abs(n) < 0.5 ? 0 : Math.sign(n));
    for (const a of domains)
      for (const b of domains) {
        const [a0, b0] = [ring[a.id]!, ring[b.id]!];
        const [a1, b1] = [at(v, a.id), at(v, b.id)];
        expect(sign(a1.x - b1.x), `${a.name}/${b.name} x`).toBe(sign(a0.x - b0.x));
        expect(sign(a1.y - b1.y), `${a.name}/${b.name} y`).toBe(sign(a0.y - b0.y));
      }
  });

  it("the open area keeps its own place; only the space around it grows", () => {
    const { view } = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 4), 4);
    expect(pos(view)["Domain:ACCOUNTS"]).toEqual([ring["Domain:ACCOUNTS"]!.x, ring["Domain:ACCOUNTS"]!.y]);
  });

  it("covered neighbours are pushed straight away (order kept), and nothing overlaps", () => {
    let v = start();
    v = expandInto(v, "Domain:ACCOUNTS", kids("ACC", 4), 4).view;
    v = expandInto(v, "Module:ACC-03", kids("PRG", 14, "Program"), 14).view;
    v = expandInto(v, "Program:PRG-13", kids("PARA", 8, "Paragraph"), 8).view;
    noSiblingOverlap(v);
    const origin = ring["Domain:ACCOUNTS"]!;
    for (const d of domains.filter((x) => x.id !== "Domain:ACCOUNTS")) {
      const was = ring[d.id]!;
      const now = at(v, d.id);
      // Pushed outward along its own direction from ACCOUNTS: the angle doesn't flip.
      const dot = (was.x - origin.x) * (now.x - origin.x) + (was.y - origin.y) * (now.y - origin.y);
      expect(dot).toBeGreaterThan(0);
    }
  });

  it("is deterministic", () => {
    const a = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 5), 5).view;
    const b = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 5), 5).view;
    expect(pos(a)).toEqual(pos(b));
  });
});

describe("collapse", () => {
  it("open → deeper → close gives every position back exactly", () => {
    const offsets: Offsets = {};
    let v = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 4), 4, offsets).view;
    const opened = pos(v);
    v = expandInto(v, "Module:ACC-01", kids("PRG", 6, "Program"), 6, offsets).view;
    const c = collapse(v, "Domain:ACCOUNTS", offsets);
    expect(Object.keys(c.nodes)).toHaveLength(7);
    expect(c.expanded).toEqual([]);
    for (const d of domains) {
      expect(at(c, d.id).x).toBeCloseTo(ring[d.id]!.x, 6);
      expect(at(c, d.id).y).toBeCloseTo(ring[d.id]!.y, 6);
    }
    // Re-opening puts the groups back exactly where they were.
    const again = expandInto(c, "Domain:ACCOUNTS", kids("ACC", 4), 4, offsets).view;
    for (const k of kids("ACC", 4)) {
      expect(at(again, k.id).x).toBeCloseTo(opened[k.id]![0]!, 6);
      expect(at(again, k.id).y).toBeCloseTo(opened[k.id]![1]!, 6);
    }
  });
});

describe(`never more than ${NODE_CAP} nodes`, () => {
  it("collapses the oldest group (never the path being opened) to make room", () => {
    let v = start();
    v = expandInto(v, "Domain:CARDS", kids("CRD", 60), 60).view;
    v = expandInto(v, "Domain:LOANS", kids("LN", 60), 60).view; // 127 on screen
    v = expandInto(v, "Domain:ACCOUNTS", kids("ACC", 4), 4).view;
    const r = expandInto(v, "Module:ACC-00", kids("PRG", 50, "Program"), 50);
    expect(Object.keys(r.view.nodes).length).toBeLessThanOrEqual(NODE_CAP);
    expect(r.collapsed).toContain("CARDS");
    expect(r.view.expanded).toContain("Domain:ACCOUNTS");
    expect(r.view.nodes["Program:PRG-00"]).toBeDefined();
  });

  it("shows part of a huge group and says how much is missing", () => {
    const r = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 300), 300);
    expect(Object.keys(r.view.nodes).length).toBe(NODE_CAP);
    expect(r.view.truncated["Domain:ACCOUNTS"]).toEqual({ shown: NODE_CAP - 7, total: 300 });
  });
});

describe("addNear", () => {
  it("puts an unresolved target beside its caller without moving anything", () => {
    let v = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 3), 3).view;
    v = expandInto(v, "Module:ACC-00", kids("PRG", 5, "Program"), 5).view;
    const before = pos(v);
    const unk = g("Unknown", "DYN-1");
    const r = addNear(v, [{ node: unk, anchor: "Program:PRG-02" }]);
    expect(r.added).toBe(1);
    expect(at(r.view, unk.id).parent).toBe("Module:ACC-00");
    for (const n of leaves(v)) if (n.parent === "Module:ACC-00") expect(pos(r.view)[n.id]).toEqual(before[n.id]);
    noSiblingOverlap(r.view);
  });

  it("floats unrelated neighbours at the top level, clear of every group", () => {
    const v = expandInto(start(), "Domain:ACCOUNTS", kids("ACC", 3), 3).view;
    const r = addNear(v, [{ node: g("Table", "CUST_MASTER"), anchor: "Module:ACC-01" }]);
    expect(at(r.view, "Table:CUST_MASTER").parent).toBeNull();
    noSiblingOverlap(r.view);
  });
});
