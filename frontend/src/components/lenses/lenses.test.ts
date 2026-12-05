import { describe, expect, it } from "vitest";

import type { ChecklistItem, ComponentCard, GraphEdge, GraphNode, MatrixRow } from "../../api/types";
import { cardIds, filterCards, groupCards } from "./cards";
import { buildFlow, flowHeight, layoutFlow, linkPath } from "./lineage";
import { cellText, modulesOf, orderRows, shade } from "./matrix";
import { lensResult, reachConfidence, whereItLives, type LensResult, type ResultInputs } from "./result";
import { defaultSort, filterRows, labelCounts, rowsOf, sortRows } from "./table";

const node = (id: string, hop: number | null, props: Record<string, unknown> = {}, direction: "upstream" | "downstream" | null = "downstream"): GraphNode => {
  const [label, name] = id.split(":") as [GraphNode["label"], string];
  return { id, label, name: name.split(".").pop()!, props, hop, direction: hop ? direction : null };
};
let n = 0;
const edge = (type: string, source: string, target: string, confidence: GraphEdge["confidence"] = "certain", props: Record<string, unknown> = {}): GraphEdge =>
  ({ id: `e${n++}`, type, source, target, confidence, evidence: "X.cbl:1", props });
const item = (id: string, tag: ChecklistItem["tag"], confidence: ChecklistItem["confidence"] = "certain"): ChecklistItem =>
  ({ id, name: id.split(":")[1]!, tag, reason: "", usesField: tag === "must_change", mode: "read", paragraphs: [], evidence: [], confidence, riskScore: null });

// A small field impact: CUST-ACCT-NO used by two programs, included only by a third.
const F = "Field:CUST-ACCT-NO";
const nodes: GraphNode[] = [
  node(F, 0, { copybook: "CUSTREC" }, null),
  node("Copybook:CUSTREC", 1, {}, "upstream"),
  node("Program:ACCTUPD", 1, { module: "ACCOUNTS-CORE", riskScore: 78, riskBand: "high" }),
  node("Program:ACCTVAL", 1, { module: "ACCOUNTS-CORE", riskScore: 40, riskBand: "medium" }),
  node("Program:LNCALC01", 1, { module: "LOANS-CALC", riskScore: 55, riskBand: "medium" }),
  node("Column:CUST_MASTER.cust_acct_no", 1, { table: "CUST_MASTER" }),
  node("Table:CUST_MASTER", 2, { domain: "ACCOUNTS" }),
  node("Job:NIGHTLY-POST", 3, { schedule: "nightly" }),
  node("BusinessRule:BR-001", 1, {}, "upstream"),
  node("System:LEGACY-BANK", null),
];
const edges: GraphEdge[] = [
  edge("DEFINES", "Copybook:CUSTREC", F),
  edge("USES_FIELD", "Program:ACCTUPD", F, "certain", { via: ["2200", "3000"] }),
  edge("USES_FIELD", "Program:ACCTVAL", F, "inferred"),
  edge("INCLUDES", "Program:ACCTUPD", "Copybook:CUSTREC"),
  edge("INCLUDES", "Program:LNCALC01", "Copybook:CUSTREC"),
  edge("MAPS_TO", F, "Column:CUST_MASTER.cust_acct_no"),
  edge("HAS_COLUMN", "Table:CUST_MASTER", "Column:CUST_MASTER.cust_acct_no"),
  edge("READS", "Program:ACCTUPD", "Table:CUST_MASTER"),
  edge("WRITES", "Program:ACCTUPD", "Table:CUST_MASTER"),
  edge("READS", "Program:ACCTVAL", "Table:CUST_MASTER", "inferred"),
  edge("RUNS", "Job:NIGHTLY-POST", "Program:ACCTUPD"),
  edge("CALLS", "Program:ACCTUPD", "Program:ACCTVAL"),
  edge("GOVERNS", "BusinessRule:BR-001", F),
];
const checklist = [item("Program:ACCTUPD", "must_change"), item("Program:ACCTVAL", "must_change", "inferred"), item("Program:LNCALC01", "must_test")];

const inputs = (over: Partial<ResultInputs> = {}): ResultInputs => ({
  impact: {
    params: { startId: F, startName: "CUST-ACCT-NO", changeType: "length", direction: "both" },
    nodes: Object.fromEntries(nodes.map((x) => [x.id, x])),
    edges: Object.fromEntries(edges.map((e) => [e.id, e])),
    result: { mode: "field", checklist } as never,
    status: "done",
  },
  answer: null,
  map: { nodes: [node("Domain:ACCOUNTS", null)], edges: [] },
  ...over,
});
const impact: LensResult = lensResult(inputs());

describe("lensResult: one result for every lens", () => {
  it("takes the impact map first, with its checklist tags, and drops the System node", () => {
    expect(impact.kind).toBe("impact");
    expect(impact.title).toBe("Impact of CUST-ACCT-NO · length change");
    expect(impact.nodes).toHaveLength(9);
    expect(Object.keys(impact.tags)).toHaveLength(3);
  });
  it("then the answer, then the exploration map", () => {
    const answer = { title: "Who calls ACCTUPD", anchor: nodes[2], nodes: nodes.slice(2, 5), edges: [] } as never;
    const a = lensResult(inputs({ impact: { ...inputs().impact, params: null }, answer }));
    expect(a.kind).toBe("answer");
    expect(a.startId).toBe("Program:ACCTUPD");
    const m = lensResult(inputs({ impact: { ...inputs().impact, params: null } }));
    expect(m).toMatchObject({ kind: "map", title: "Exploration map", startId: null });
  });
});

describe("reach confidence and where things live", () => {
  it("uses the strongest link back to the previous hop", () => {
    const c = reachConfidence(impact.nodes, impact.edges);
    expect(c[F]).toBeNull(); // the start
    expect(c["Program:ACCTVAL"]).toBe("inferred"); // its only link to hop 0 is inferred
    expect(c["Table:CUST_MASTER"]).toBe("certain"); // ACCTUPD's link is certain, ACCTVAL's inferred
  });
  it("names the module, table or copybook", () => {
    expect(whereItLives(nodes[2]!)).toBe("ACCOUNTS-CORE");
    expect(whereItLives(nodes[5]!)).toBe("CUST_MASTER");
    expect(whereItLives(nodes[6]!)).toBe("ACCOUNTS");
    expect(whereItLives(nodes[7]!)).toBeNull();
  });
});

describe("table lens", () => {
  const rows = rowsOf(impact);
  it("tags must-change first, then the riskiest", () => {
    expect(defaultSort(impact)).toEqual({ key: "tag", desc: false });
    const sorted = sortRows(rows, defaultSort(impact)).map((r) => r.name);
    expect(sorted.slice(0, 3)).toEqual(["ACCTUPD", "ACCTVAL", "LNCALC01"]);
    expect(rows.find((r) => r.id === F)?.direction).toBe("start");
  });
  it("sorts any column with empty values last, both ways", () => {
    const desc = sortRows(rows, { key: "risk", desc: true }).map((r) => r.risk);
    expect(desc.slice(0, 3)).toEqual([78, 55, 40]);
    expect(desc.at(-1)).toBeNull();
    expect(sortRows(rows, { key: "risk", desc: false }).at(-1)?.risk).toBeNull();
  });
  it("filters by text and type, and counts types", () => {
    expect(filterRows(rows, "accounts-core", new Set()).map((r) => r.name)).toEqual(["ACCTUPD", "ACCTVAL"]);
    expect(filterRows(rows, "", new Set(["Table"]))).toHaveLength(1);
    expect(labelCounts(rows)[0]).toEqual(["Program", 3]);
  });
});

describe("matrix lens", () => {
  const rows: MatrixRow[] = [
    { id: "Module:B", name: "B", group: "LOANS", cluster: 0, size: 3, riskBand: null },
    { id: "Module:A", name: "A", group: "ACCOUNTS", cluster: 1, size: 5, riskBand: null },
    { id: "Module:C", name: "C", group: "ACCOUNTS", cluster: 0, size: 2, riskBand: null },
  ];
  it("groups rows by business area or by cluster", () => {
    const area = orderRows(rows, "area");
    expect(area.rows.map((r) => r.name)).toEqual(["A", "C", "B"]);
    expect(area.groups).toEqual([{ name: "ACCOUNTS", start: 0, count: 2 }, { name: "LOANS", start: 2, count: 1 }]);
    expect(orderRows(rows, "cluster").groups.map((g) => g.name)).toEqual(["Cluster 1", "Cluster 2"]);
  });
  it("shades on a square-root scale and describes cells", () => {
    expect(shade(0, 10)).toBe(0);
    expect(shade(10, 10)).toBe(1);
    expect(shade(1, 100)).toBeCloseTo(0.235);
    expect(cellText({ source: "a", target: "b", weight: 3, certain: 1, inferred: 0, unresolved: 2 }, "A", "B"))
      .toBe("A depends on B: 3 links (1 certain, 2 unresolved)");
  });
  it("knows which modules the result touches", () => {
    expect([...modulesOf(impact)].sort()).toEqual(["Module:ACCOUNTS-CORE", "Module:LOANS-CALC"]);
  });
});

describe("lineage lens", () => {
  const flow = buildFlow(impact);
  const link = (s: string, t: string) => flow.links.find((l) => l.source === s && l.target === t);
  it("puts each type in its column: data items → programs & columns → tables → jobs", () => {
    expect(flow.columns).toEqual(["Data items & layouts", "Programs & columns", "Tables", "Jobs & screen actions"]);
    expect(Object.fromEntries(flow.nodes.map((x) => [x.name, x.col]))).toMatchObject({
      "CUST-ACCT-NO": 0, CUSTREC: 0, ACCTUPD: 1, cust_acct_no: 1, CUST_MASTER: 2, "NIGHTLY-POST": 3,
    });
  });
  it("turns links into flows, widths = how many links", () => {
    expect(link(F, "Program:ACCTUPD")).toMatchObject({ kind: "uses", value: 2 }); // two paragraphs
    expect(link("Program:ACCTUPD", "Table:CUST_MASTER")).toMatchObject({ kind: "readwrite", value: 2 });
    expect(link("Program:ACCTUPD", "Job:NIGHTLY-POST")).toMatchObject({ kind: "runs" });
    expect(link("Column:CUST_MASTER.cust_acct_no", "Table:CUST_MASTER")).toMatchObject({ kind: "column" });
  });
  it("draws 'includes the layout' only for programs that don't use the field", () => {
    expect(link("Copybook:CUSTREC", "Program:LNCALC01")).toMatchObject({ kind: "includes" });
    expect(link("Copybook:CUSTREC", "Program:ACCTUPD")).toBeUndefined();
  });
  it("leaves out calls and rules, and counts what it left out", () => {
    expect(flow.links.some((l) => l.source === "Program:ACCTUPD" && l.target === "Program:ACCTVAL")).toBe(false);
    expect(flow.unlinked).toBe(1); // BR-001
  });
  it("lays out without overlaps, inside the box", () => {
    const h = flowHeight(flow, 300);
    const lay = layoutFlow(flow, 600, h);
    for (let c = 0; c < 4; c++) {
      const col = lay.nodes.filter((x) => x.col === c).sort((a, b) => a.y - b.y);
      col.slice(1).forEach((x, i) => expect(x.y).toBeGreaterThanOrEqual(col[i]!.y + col[i]!.h));
      col.forEach((x) => expect(x.y + x.h).toBeLessThanOrEqual(h + 0.01));
    }
    expect(lay.nodes.find((x) => x.col === 3)?.x).toBe(600 - 12);
    expect(lay.links).toHaveLength(flow.links.length);
    expect(linkPath({ x0: 0, x1: 10, y0: 1, y1: 5 })).toBe("M0,1C5,1 5,5 10,5");
  });
  it("is empty for a result with no data flow", () => {
    const f = buildFlow(lensResult(inputs({ impact: { ...inputs().impact, params: null } })));
    expect(f.links).toHaveLength(0);
  });
});

describe("cards lens", () => {
  const card = (id: string, extra: Partial<ComponentCard> = {}): ComponentCard => ({
    id, label: id.split(":")[0] as ComponentCard["label"], name: id.split(":")[1]!, purpose: "p", where: null,
    domain: null, cluster: null, riskScore: null, riskBand: null, sections: [], ...extra,
  });
  it("puts the start first, then must change, then the riskiest", () => {
    expect(cardIds(impact).slice(0, 4)).toEqual([F, "Program:ACCTUPD", "Program:ACCTVAL", "Program:LNCALC01"]);
  });
  it("filters by text in sections, type, band and tag", () => {
    const cards = [
      card("Program:ACCTUPD", { riskBand: "high", sections: [{ key: "k", title: "Reads", items: ["CUST_MASTER"], total: 1 }] }),
      card("Program:LNCALC01", { riskBand: "medium" }),
      card("Table:CUST_MASTER"),
    ];
    const f = { text: "", types: new Set<ComponentCard["label"]>(), band: "" as const, tag: "" as const, tags: impact.tags };
    expect(filterCards(cards, { ...f, text: "cust_master" }).map((c) => c.name)).toEqual(["ACCTUPD", "CUST_MASTER"]);
    expect(filterCards(cards, { ...f, band: "high" })).toHaveLength(1);
    expect(filterCards(cards, { ...f, tag: "must_test" }).map((c) => c.name)).toEqual(["LNCALC01"]);
    expect(filterCards(cards, { ...f, types: new Set(["Table"]) })).toHaveLength(1);
  });
  it("groups by business area or cluster, the catch-all last", () => {
    const cards = [card("Field:X"), card("Program:A", { domain: "LOANS", cluster: 9 }), card("Program:B", { domain: "ACCOUNTS", cluster: 1 }), card("Program:C", { domain: "KYC", cluster: 1 })];
    expect(groupCards(cards, "area").map((g) => g.name)).toEqual(["Accounts", "KYC", "Loans", "Shared (no business area)"]);
    expect(groupCards(cards, "cluster").map((g) => [g.name, g.cards.length])).toEqual([["Cluster 2", 2], ["Cluster 10", 1], ["Not in a cluster (data, rules, jobs)", 1]]);
    expect(groupCards(cards, "area", "Program:A")[0]?.name).toBe("Loans"); // the start's group first
  });
});
