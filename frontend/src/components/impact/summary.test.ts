import { describe, expect, it } from "vitest";

import type { GraphNode } from "../../api/types";
import { byHop, candidates, countTags, honesty } from "./summary";

describe("impact summary helpers", () => {
  it("honesty meter counts each confidence and never rounds a guess up to 100%", () => {
    const edges = [...Array(199).fill({ confidence: "certain" }), { confidence: "inferred" }] as { confidence: "certain" | "inferred" }[];
    const h = honesty(edges);
    expect(h).toMatchObject({ certain: 199, inferred: 1, unresolved: 0, total: 200, pct: 99 });
    expect(h.share.certain + h.share.inferred).toBeCloseTo(1);
    expect(honesty([]).pct).toBe(100);
  });

  it("counts checklist tags", () => {
    expect(countTags([{ tag: "must_change" }, { tag: "must_test" }, { tag: "must_change" }]))
      .toEqual({ must_change: 2, must_test: 1, safe: 0 });
  });

  it("groups by hop, leaving out the start", () => {
    const n = (id: string, hop: number, label: GraphNode["label"] = "Program"): GraphNode => ({ id, label, name: id, props: {}, hop });
    const groups = byHop([n("S", 0), n("b", 2), n("a", 1), n("T", 1, "Table"), n("c", 1)], "S");
    expect(groups.map(([h, ns]) => [h, ns.map((x) => x.id)])).toEqual([[1, ["a", "c", "T"]], [2, ["b"]]]);
  });

  it("reads unresolved-call candidates defensively", () => {
    expect(candidates({ id: "u", label: "Unknown", name: "?", props: { candidates: ["A", 3, "B"] } })).toEqual(["A", "B"]);
    expect(candidates(undefined)).toEqual([]);
  });
});
