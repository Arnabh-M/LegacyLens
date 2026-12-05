import { describe, expect, it } from "vitest";

import type { EvidenceRef, Explanation } from "../../api/types";
import { chipTitle, defaultWording, isRewrite, sourceLine } from "./evidence";
import { whereToShow } from "./highlight";

const onMap = new Set(["Program:ACCTUPD", "Program:ACCTVAL"]);
const has = (id: string) => onMap.has(id);

describe("whereToShow (clicking an evidence chip)", () => {
  it("uses the map on screen: impact first, then the answer map", () => {
    expect(whereToShow(["Program:X"], { impact: true, answer: true }, has)).toBe("impact");
    expect(whereToShow(["Program:X"], { impact: false, answer: true }, has)).toBe("answer");
  });
  it("highlights on the exploration map, bringing missing nodes onto it first", () => {
    expect(whereToShow(["Program:ACCTUPD", "Program:ACCTVAL"], { impact: false, answer: false }, has)).toBe("graph");
    expect(whereToShow(["Program:ACCTUPD", "Table:ACCT_BAL"], { impact: false, answer: false }, has)).toBe("bring");
  });
});

const edge: EvidenceRef = {
  ref: "e3", kind: "edge", id: "5:x:1", label: "CALLS", name: "ACCTUPD → ACCTVAL",
  nodeIds: ["Program:ACCTUPD", "Program:ACCTVAL"], evidence: "ACCTUPD.cbl:412", confidence: "inferred",
};

describe("evidence helpers", () => {
  it("titles a link with its evidence and an uncertain confidence", () => {
    expect(chipTitle(edge)).toBe("CALLS ACCTUPD → ACCTVAL · ACCTUPD.cbl:412 · inferred");
    expect(chipTitle({ ...edge, confidence: "certain" })).toBe("CALLS ACCTUPD → ACCTVAL · ACCTUPD.cbl:412");
    expect(chipTitle({ ...edge, kind: "node", label: "Program", name: "ACCTUPD" })).toBe("Program ACCTUPD");
  });

  it("picks the wording from the role", () => {
    expect(defaultWording("developer")).toBe("developer");
    expect(defaultWording("architect")).toBe("business");
    expect(defaultWording(null)).toBe("business");
  });

  it("says who wrote the explanation and how grounded it is", () => {
    const x: Explanation = {
      summary: [], risks: [], followUps: [], source: "llm", model: "Groq · openai/gpt-oss-120b",
      wording: "business", groundedIn: 9, contextSize: 56, dropped: 2, note: null,
    };
    expect(sourceLine(x)).toBe("AI-written (Groq · openai/gpt-oss-120b), grounded in 9 of 56 graph items · 2 unsupported sentences removed.");
    expect(sourceLine({ ...x, dropped: 0 })).not.toMatch(/removed/);
    expect(sourceLine({ ...x, source: "rules", note: "AI is off" })).toBe("AI is off");
  });

  it("tells rewrites apart from plain passes", () => {
    expect(isRewrite("LIMIT 300 added")).toBe(true);
    expect(isRewrite("Path length capped at 5 steps")).toBe(true);
    expect(isRewrite("Read-only")).toBe(false);
    expect(isRewrite("Neo4j EXPLAIN passed")).toBe(false);
  });
});
