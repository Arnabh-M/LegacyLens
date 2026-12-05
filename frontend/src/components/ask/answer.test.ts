import { describe, expect, it } from "vitest";

import type { AskAnswer, AskResponse, GraphNode } from "../../api/types";
import { answerMap, impactStart, waitingReason } from "./answer";

const node = (id: string, hop: number, direction: "upstream" | "downstream" = "downstream"): GraphNode =>
  ({ id, label: "Program", name: id.split(":")[1] ?? id, props: {}, hop, direction });

const answer = (nodes: GraphNode[], anchor: GraphNode | null): AskAnswer => ({
  intent: "path_between", title: "", anchor, interpretation: "", answerSummary: "", rows: [], cypher: "",
  params: {}, runAs: "answer", table: null, nodes, edges: [], truncated: false, totalAvailable: nodes.length, unresolved: [], followUps: [],
});

describe("answerMap", () => {
  it("puts the anchor in the middle and each hop one band further out", () => {
    const a = node("Program:A", 0);
    const m = answerMap(answer([a, node("Program:B", 1), node("Program:C", 2), node("Program:D", 3)], a));
    expect(m.layout.pos["Program:A"]).toEqual({ x: 0, y: 0 });
    const [b, c, d] = ["Program:B", "Program:C", "Program:D"].map((id) => m.layout.pos[id]?.x ?? NaN) as [number, number, number];
    expect(b).toBeGreaterThan(0);
    expect(c).toBeGreaterThan(b);
    expect(d).toBeGreaterThan(c);
  });

  it("draws upstream answers to the left", () => {
    const a = node("Program:A", 0);
    const m = answerMap(answer([a, node("Program:B", 1, "upstream")], a));
    expect(m.layout.pos["Program:B"]?.x).toBeLessThan(0);
  });

  it("places every node even when hops arrive out of order", () => {
    const a = node("System:S", 0);
    const m = answerMap(answer([a, node("Program:C", 2), node("Program:B", 1)], a));
    expect(Object.keys(m.layout.pos).sort()).toEqual(["Program:B", "Program:C", "System:S"]);
    expect(m.layout.pos["Program:C"]?.x ?? 0).toBeGreaterThan(m.layout.pos["Program:B"]?.x ?? 0);
  });
});

const card = (over: Partial<AskResponse>): AskResponse => ({
  question: "", interpretation: "", matchedEntities: [], ambiguities: [], source: "template",
  intent: "field_impact", title: "", confidence: 0.92, params: {}, paramSpec: [], cypher: "",
  autoRun: true, queryToken: "t", runAs: "impact", suggestions: [], message: null, routedBy: "rules", checks: [], model: null, ...over,
});

describe("impactStart", () => {
  it("takes the node, change type and new PIC from the card", () => {
    const c = card({
      params: { id: "Field:CUST-ACCT-NO", change: "length", newPic: "9(12)" },
      matchedEntities: [{ id: "Field:CUST-ACCT-NO", label: "Field", name: "CUST-ACCT-NO", context: "", score: 1, text: "CUST-ACCT-NO", alternatives: [] }],
    });
    expect(impactStart(c)).toEqual({ node: { id: "Field:CUST-ACCT-NO", label: "Field", name: "CUST-ACCT-NO" }, changeType: "length", newPic: "9(12)" });
  });

  it("returns null when the card names nothing", () => {
    expect(impactStart(card({ params: {} }))).toBeNull();
  });
});

describe("waitingReason", () => {
  it("explains why the card didn't run by itself", () => {
    expect(waitingReason(card({ autoRun: true }))).toBeNull();
    expect(waitingReason(card({ autoRun: false }))).toMatch(/press Run/);
    expect(waitingReason(card({ autoRun: false, ambiguities: [{ text: "x", options: [] }] }))).toMatch(/Pick/);
  });
});
