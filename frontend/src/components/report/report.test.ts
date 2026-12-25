import { describe, expect, it } from "vitest";

import type { AskAnswer, AskResponse, FieldImpactResult, GraphEdge, GraphNode, ImpactResult } from "../../api/types";
import { answerReport } from "./answer";
import { esc, fileName } from "./markdown";
import { impactReport, scopeOf, testScopeReport, type ImpactReportInput } from "./report";

const at = new Date("2026-12-05T10:30:00Z");
const n = (id: string, hop: number, props: Record<string, unknown> = {}): GraphNode => {
  const [label, name] = id.split(":") as [GraphNode["label"], string];
  return { id, label, name, props, hop, direction: hop ? "downstream" : null };
};
const e = (id: string, type: string, source: string, target: string, confidence: GraphEdge["confidence"], evidence = ""): GraphEdge =>
  ({ id, type, source, target, confidence, evidence, props: {} });

const start = n("Field:CUST-ACCT-NO", 0);
const nodes = [start, n("Program:ACCTUPD", 1, { riskScore: 78, module: "ACCOUNTS-CORE" }), n("Program:STMTGEN", 1, { riskScore: 20 }),
  n("Table:CUST_MASTER", 2, { domain: "ACCOUNTS" }), n("Job:NIGHTLY-POST", 2, { schedule: "Nightly" }),
  n("BusinessRule:BR-001", 1, { text: "Account numbers are 10 digits." }), n("Unknown:DYN-1", 2, { candidates: ["ACCTVAL"] })];
const edges = [e("e1", "USES_FIELD", "Program:ACCTUPD", "Field:CUST-ACCT-NO", "certain", "ACCTUPD.cbl:212"),
  e("e2", "WRITES", "Program:ACCTUPD", "Table:CUST_MASTER", "inferred", "ACCTUPD.cbl:300"),
  e("e3", "CALLS", "Program:ACCTUPD", "Unknown:DYN-1", "unresolved", "ACCTUPD.cbl:410")];

const field: FieldImpactResult = {
  start, mode: "field", nodes: [], edges: [], truncated: false, totalAvailable: 7, unresolved: [],
  summary: { byLabel: {}, upstream: 0, downstream: 6, maxHop: 2, certainEdges: 1, inferredEdges: 1, unresolvedEdges: 1, certainShare: 0.33, text: "2 programs use CUST-ACCT-NO." },
  risk: null, followUps: ["Where is CUST-ACCT-NO used?"], changeType: "length", pic: "PIC 9(10)", newPic: "9(12)",
  counts: { programsUsing: 1, programsIncludeOnly: 1, programsViaTables: 0, tables: 1, columns: 0, rules: 1, jobs: 1, transactions: 0, unresolved: 1, hiddenInferred: 0 },
  checklist: [
    { id: "Program:ACCTUPD", name: "ACCTUPD", tag: "must_change", reason: "Moves the account | number.", usesField: true, mode: "write", paragraphs: ["2200-READ-ACCOUNT"], evidence: ["ACCTUPD.cbl:212"], confidence: "certain", riskScore: 78 },
    { id: "Program:STMTGEN", name: "STMTGEN", tag: "must_test", reason: "Includes CUSTREC only", usesField: false, mode: null, paragraphs: [], evidence: [], confidence: "inferred", riskScore: 20 },
  ],
  testScope: [{ id: "Job:NIGHTLY-POST", name: "NIGHTLY-POST", label: "Job", schedule: "Nightly", programs: ["ACCTUPD"] }],
};

const input = (over: Partial<ImpactReportInput> = {}): ImpactReportInput => ({
  params: { startId: start.id, startLabel: "Field", startName: "CUST-ACCT-NO", direction: "both", depth: 3, includeInferred: true, changeType: "length", newPic: "9(12)" },
  result: field, nodes, edges, truncated: false, role: "business", at, database: "neo4j",
  unresolved: [{ edgeId: "e3", from: "ACCTUPD", hint: "WS-PGM", kind: "dynamic_call", evidence: "ACCTUPD.cbl:410" }],
  ...over,
});

/** Every Markdown table row has as many cells as its header (an unescaped pipe would break it). */
function tablesAreWellFormed(md: string) {
  const cells = (line: string) => line.replace(/\\\|/g, "").split("|").length;
  const lines = md.split("\n");
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]!.startsWith("| ") || lines[i - 1]?.startsWith("|")) continue;
    const width = cells(lines[i]!);
    for (let j = i; j < lines.length && lines[j]!.startsWith("|"); j++) expect(cells(lines[j]!), lines[j]).toBe(width);
  }
}

describe("impact report (D-064)", () => {
  const md = impactReport(input());

  it("has every section, in reading order", () => {
    const order = ["# Impact report: CUST-ACCT-NO", "## Summary", "## Change checklist", "### Must change (1)", "### Must test (1)",
      "## Test scope (1)", "## Business rules affected (1)", "## What we couldn't resolve (1)", "## Everything reached (6)",
      "## Evidence: every link (3)", "## Questions to ask next"];
    const at = order.map((h) => md.indexOf(h));
    expect(at.every((i) => i >= 0), JSON.stringify(order.filter((_, k) => at[k]! < 0))).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it("states the change, the settings and how sure the links are", () => {
    expect(md).toContain("What breaks if the data item `CUST-ACCT-NO` (PIC 9(10)) gets a length change to `9(12)`.");
    expect(md).toContain("2026-12-05 10:30 UTC");
    expect(md).toContain("up to 3 hops, inferred links included");
    expect(md).toContain("**Confidence:** 33% of the 3 links in this result are certain (1 certain, 1 inferred, 1 unresolved).");
  });

  it("writes the checklist and test scope as tick boxes with evidence", () => {
    expect(md).toContain("- [ ] `ACCTUPD` (risk 78 · writes it): Moves the account \\| number. Steps: `2200-READ-ACCOUNT`. Evidence: `ACCTUPD.cbl:212`.");
    expect(md).toContain("- [ ] `STMTGEN` (risk 20 · inferred: check it): Includes CUSTREC only.");
    expect(md).toContain("- [ ] `NIGHTLY-POST` (scheduled job, Nightly): runs `ACCTUPD`");
    expect(md).toContain("| `ACCTUPD` | `WS-PGM` | dynamic call | `ACCTUPD.cbl:410` | `ACCTVAL` |");
  });

  it("keeps every table well formed", () => tablesAreWellFormed(md));

  it("uses the role's wording for types", () => {
    expect(impactReport(input({ role: "business" }))).toContain("| Database tables | 1 |");
    const generic: ImpactResult = { ...field, mode: "generic" } as ImpactResult;
    const forDev = impactReport(input({ role: "developer", result: generic, params: { ...input().params, startLabel: "Program", startName: "ACCTUPD", startId: "Program:ACCTUPD" } }));
    expect(forDev).toContain("| COBOL program (Program) | 1 |");
    expect(forDev).not.toContain("## Change checklist");
  });

  it("warns when only the nearest items are listed", () => {
    expect(impactReport(input({ truncated: true }))).toContain("> Only the nearest items are included: more were found.");
  });

  it("includes approval tier, unified traffic-light action plan, and verified calls when present", () => {
    const withPlan: FieldImpactResult = {
      ...field,
      actions: {
        basis: "field",
        mustChange: [{ id: "Program:ACCTUPD", name: "ACCTUPD", label: "Program", reason: "Reads CUST-ACCT-NO", evidence: ["ACCTUPD.cbl:212"], confidence: "certain", riskScore: 78 }],
        mustTest: [{ id: "Program:STMTGEN", name: "STMTGEN", label: "Program", reason: "Includes CUSTREC only", evidence: [], confidence: "inferred", riskScore: 20 }],
        safe: [{ id: "Program:SAFE01", name: "SAFE01", label: "Program", reason: "Uses table only", evidence: [], confidence: "certain", riskScore: 5 }],
        manualAudit: [{ id: "Unknown:DYN-1", name: "ACCTUPD → WS-PGM", label: "Unknown", reason: "Dynamic call", evidence: ["ACCTUPD.cbl:410"], confidence: "unresolved", riskScore: null }],
        rules: { must_change: "Edit and test.", must_test: "Recompile and retest." },
        certainLinks: 1, totalLinks: 3, confidencePct: 33,
        tier: { level: 3, name: "Controlled", approver: "Change board", reasons: ["Reaches sensitive data (CUST-ACCT-NO)."], sensitive: ["CUST-ACCT-NO"] },
      },
      verified: [{ source: "ACCTUPD", target: "ACCTVAL", hint: "CALL WS-PGM", evidence: "ACCTUPD.cbl:410", expert: "Ada", reason: "Checked JCL", verifiedAt: "2026-12-25T10:00:00+00:00" }],
    };
    const out = impactReport(input({ result: withPlan }));
    for (const s of [
      "## Approval tier: Tier 3 · Change board (Controlled)",
      "**Sensitive data reached:** `CUST-ACCT-NO`",
      "## Action plan", "### Must change (1)", "### Must test (1)", "### Safe (1)", "### Manual audit (1)",
      "## Verified calls (1)", "| `ACCTUPD` | `ACCTVAL` | `CALL WS-PGM` | `ACCTUPD.cbl:410` | Ada | `2026-12-25T10:00:00+00:00` | Checked JCL |",
    ]) expect(out).toContain(s);
    tablesAreWellFormed(out);

    const scope = testScopeReport(input({ result: withPlan }));
    expect(scope).toContain("## Approval tier: Tier 3 · Change board (Controlled)");
    expect(scope).toContain("### Safe (1)");
    expect(scope).toContain("## Verified calls (1)");
    tablesAreWellFormed(scope);
  });
});

describe("test scope export", () => {
  const md = testScopeReport(input());
  it("lists what to re-run, retest and check by hand", () => {
    for (const s of ["# Test scope: CUST-ACCT-NO", "## Re-run (1)", "## Recompile and retest", "### Must change (1)", "- [ ] `ACCTUPD` (risk 78)", "## Check by hand",
      "- [ ] `ACCTUPD` calls `WS-PGM` (`ACCTUPD.cbl:410`)"]) expect(md).toContain(s);
  });
  it("takes the jobs reached when there is no field checklist", () => {
    const generic = { ...field, mode: "generic" } as ImpactResult;
    expect(scopeOf({ result: generic, nodes }).map((s) => s.name)).toEqual(["NIGHTLY-POST"]);
  });
});

describe("answer export", () => {
  const answer: AskAnswer = {
    intent: "who_calls", title: "Who depends on it", anchor: n("Program:ACCTUPD", 0), interpretation: "Programs that call ACCTUPD, up to 3 hops.",
    answerSummary: "28 programs depend on ACCTUPD.", rows: [{ id: "Program:PAYPOST", label: "Program", name: "PAYPOST", hop: 1, note: "calls it", riskScore: 44 }],
    cypher: "MATCH (a:Program {uid: $id})<-[:CALLS*1..3]-(b) RETURN b", params: { id: "ACCTUPD", depth: 3 }, runAs: "answer", table: null,
    nodes, edges, truncated: false, totalAvailable: 1, unresolved: [], followUps: ["What does ACCTUPD depend on?"],
  };
  const card = { source: "template", title: "Who depends on it", routedBy: "rules", model: null, intent: "who_calls" } as AskResponse;
  const md = answerReport({ question: "Which programs depend on ACCTUPD?", card, answer, role: "architect", at });
  it("includes the question, who answered it, the results and the exact query", () => {
    for (const s of ["# Answer: Which programs depend on ACCTUPD?", "**Answered by:** the vetted template “Who depends on it”",
      "| `PAYPOST` | Program | 1 | calls it | 44 |", "```cypher\nMATCH (a:Program {uid: $id})<-[:CALLS*1..3]-(b) RETURN b\n```",
      "- `$depth = 3`", "## Questions to ask next"]) expect(md).toContain(s);
    tablesAreWellFormed(md);
  });
});

describe("markdown helpers", () => {
  it("escapes only what would break a table or become HTML", () => {
    expect(esc("CUST_MASTER | <b>\nnext")).toBe("CUST_MASTER \\| &lt;b> next");
  });
  it("makes file names that are safe everywhere", () => {
    expect(fileName("impact", "CUST-ACCT-NO", "length-change", "2026-12-05")).toBe("impact-CUST-ACCT-NO-length-change-2026-12-05.md");
    expect(fileName("answer", "a/b:c*?")).toBe("answer-a_b_c_.md");
  });
});
