import { describe, expect, it } from "vitest";

import type { GraphEdge, GraphNode } from "../../api/types";
import {
  buildFlow, clampZoom, fitTransform, stageCounts, stageHeading, traceChain, traceLinkChain,
  ZOOM_MAX, ZOOM_MIN,
} from "./lineage";
import type { LensResult } from "./result";

const node = (id: string, label: GraphNode["label"]): GraphNode => ({
  id, label, name: id.split(":")[1] ?? id, props: {},
});

const edge = (id: string, type: string, source: string, target: string): GraphEdge => ({
  id, type, source, target, confidence: "certain", evidence: "", props: {},
});

const sampleResult: LensResult = {
  kind: "impact",
  startId: "Field:CUST-ACCT-NO",
  title: "CUST-ACCT-NO",
  running: false,
  tags: {},
  nodes: [
    node("Field:CUST-ACCT-NO", "Field"),
    node("Program:ACCTUPD", "Program"),
    node("Table:CUST_MASTER", "Table"),
    node("Job:NIGHTLY-POST", "Job"),
    node("BusinessRule:BR-001", "BusinessRule"),
  ],
  edges: [
    edge("e1", "USES_FIELD", "Program:ACCTUPD", "Field:CUST-ACCT-NO"),
    edge("e2", "WRITES", "Program:ACCTUPD", "Table:CUST_MASTER"),
    edge("e3", "RUNS", "Job:NIGHTLY-POST", "Program:ACCTUPD"),
  ],
};

describe("Living LineageLens helpers", () => {
  it("traces full multi-hop upstream and downstream chains for a node", () => {
    const flow = buildFlow(sampleResult);
    const t = traceChain(flow, "Program:ACCTUPD");
    expect(t.upstreamCount).toBe(1); // Field:CUST-ACCT-NO
    expect(t.downstreamCount).toBe(2); // Table:CUST_MASTER + Job:NIGHTLY-POST
    expect(t.nodes).toEqual(new Set([
      "Field:CUST-ACCT-NO",
      "Program:ACCTUPD",
      "Table:CUST_MASTER",
      "Job:NIGHTLY-POST",
    ]));
    expect(t.links.size).toBe(3);
  });

  it("traces upstream and downstream chains across a hovered ribbon", () => {
    const flow = buildFlow(sampleResult);
    const t = traceLinkChain(flow, "Program:ACCTUPD", "Table:CUST_MASTER");
    expect(t.nodes.has("Field:CUST-ACCT-NO")).toBe(true);
    expect(t.nodes.has("Table:CUST_MASTER")).toBe(true);
    expect(t.links.has("Field:CUST-ACCT-NO|Program:ACCTUPD")).toBe(true);
    expect(t.links.has("Program:ACCTUPD|Table:CUST_MASTER")).toBe(true);
  });

  it("computes stage counts, headings, and handles empty flow", () => {
    const flow = buildFlow(sampleResult);
    expect(stageCounts(flow)).toEqual([1, 1, 1, 1]);
    expect(flow.columns.map(stageHeading)).toEqual(["FIELDS", "PROGRAMS", "DATA STORES", "JOBS"]);

    const empty = buildFlow({ kind: "map", startId: null, title: "Empty", running: false, tags: {}, nodes: [], edges: [] });
    expect(empty.links).toHaveLength(0);
    expect(stageCounts(empty)).toEqual([]);
  });

  it("clamps zoom bounds and computes centered fit transforms", () => {
    expect(clampZoom(0.1)).toBe(ZOOM_MIN);
    expect(clampZoom(5.0)).toBe(ZOOM_MAX);
    const fit = fitTransform(1000, 500, 800, 600, 20);
    expect(fit.k).toBeGreaterThanOrEqual(ZOOM_MIN);
    expect(fit.k).toBeLessThanOrEqual(ZOOM_MAX);
    expect(fit.x).toBeGreaterThan(0);
  });
});
