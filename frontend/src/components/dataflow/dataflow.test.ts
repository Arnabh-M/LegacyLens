import { describe, expect, it } from "vitest";

import { layoutTrace, columnsOf } from "./layout";
import { callView, cleanReasons, clashKeys, edgeDirections, edgeFindings, fileName, lineLabel, PATH_LABEL, pathNames, statsLine, statusInfo } from "./model";
import type { DfCall, DfEdge, DfFinding, DfPath, DfSite, DfTrace, DfVariable } from "./types";

const ev = (line: number, end = line) => ({ file: "app/cbl/PGM1.cbl", startLine: line, endLine: end, startColumn: 1, endColumn: 40 });
const site = (n: number, text = "MOVE X TO Y"): DfSite => ({ id: `s${n}`, program: "PGM1", paragraph: "P1", operation: "MOVE", evidence: ev(n), text });
const v = (name: string, program = "PGM1"): DfVariable => ({
  id: `${program}:${name}`, name, label: "FlowVariable", program, programUid: `Program:${program}`, storage: "WORKING-STORAGE",
  qualified: [name], declaration: ev(10), pic: "X(10)", fieldUid: null, mapping: "unavailable", traceable: true,
});
const e = (id: string, s: DfVariable, t: DfVariable, line: number, status = "supported"): DfEdge => ({
  id, source: s.id, target: t.id, type: "FLOWS_TO", operation: "MOVE", confidence: "inferred", status,
  site: site(line), sourceDefinitions: [], targetDefinition: "", reasons: [],
});

// A → B → ROOT (upstream, one definition-consistent two-step path) and ROOT → D (downstream).
const A = v("A"), B = v("B"), C = v("C"), ROOT = v("ROOT"), D = v("D");
const eAB = e("ab", A, B, 20), eBR = e("br", B, ROOT, 21), eCR = e("cr", C, ROOT, 21), eRD = e("rd", ROOT, D, 30, "partial");
const paths: DfPath[] = [
  { direction: "up", status: "direct", edges: ["br"] },
  { direction: "up", status: "direct", edges: ["cr"] },
  { direction: "up", status: "definition-consistent", edges: ["ab", "br"] },
  { direction: "down", status: "potential", edges: ["rd"] },
];
const trace: DfTrace = {
  available: true, status: "ok", revision: "r", limitations: [], root: ROOT, choices: [], nodes: [ROOT, A, B, C, D],
  edges: [eAB, eBR, eCR, eRD], paths, definitions: {}, boundaries: [], findings: [], summary: {}, truncated: false,
  analysisMode: "definition_consistent",
};

describe("layout", () => {
  it("puts the root in the middle, sources to the left by hop, destinations to the right", () => {
    const cols = columnsOf(trace);
    expect(cols.get(ROOT.id)).toBe(0);
    expect(cols.get(B.id)).toBe(-1);
    expect(cols.get(C.id)).toBe(-1);
    expect(cols.get(A.id)).toBe(-2);
    expect(cols.get(D.id)).toBe(1);
  });

  it("is deterministic and left-to-right", () => {
    const a = layoutTrace(trace);
    const b = layoutTrace({ ...trace, edges: [...trace.edges].reverse(), nodes: [...trace.nodes].reverse() });
    const pos = (l: ReturnType<typeof layoutTrace>) => l.boxes.map((x) => `${x.id}@${x.x},${x.y}`).sort();
    expect(pos(a)).toEqual(pos(b));
    expect(a.byId.get(ROOT.id)!.x).toBe(0);
    expect(a.byId.get(A.id)!.x).toBeLessThan(a.byId.get(B.id)!.x);
    expect(a.byId.get(D.id)!.x).toBeGreaterThan(0);
    expect(a.wires).toHaveLength(4);
  });

  it("gives two inputs of one statement their own arrowhead on the same target", () => {
    const l = layoutTrace(trace);
    const ends = l.wires.filter((w) => w.edge.target === ROOT.id).map((w) => w.d.split(" ").slice(-2).join(" "));
    expect(new Set(ends).size).toBe(2);
  });
});

describe("paths", () => {
  it("names a path only from its own ordered edge ids (never chains edges itself)", () => {
    const edges = new Map(trace.edges.map((x) => [x.id, x]));
    const nodes = new Map(trace.nodes.map((x) => [x.id, x]));
    expect(pathNames(paths[2]!, edges, nodes)).toEqual(["A", "B", "ROOT"]);
    // A→B and B→ROOT both exist, but the direct path [br] must not become A→B→ROOT.
    expect(pathNames(paths[0]!, edges, nodes)).toEqual(["B", "ROOT"]);
  });

  it("tags each edge with the side it came from in the backend's paths", () => {
    const d = edgeDirections(trace);
    expect(d.get("ab")).toBe("up");
    expect(d.get("rd")).toBe("down");
  });

  it("never calls lineage verified, proven or runtime", () => {
    for (const label of Object.values(PATH_LABEL)) expect(label).not.toMatch(/verified|proven|runtime/i);
    expect(PATH_LABEL["definition-consistent"]).toBe("Possible lineage (definition-consistent)");
  });
});

describe("confidence and evidence", () => {
  it("draws real source dependencies solid and partial ones dashed", () => {
    expect(statusInfo("supported").style).toBe("solid");
    expect(statusInfo("uncertain").style).toBe("solid");
    expect(statusInfo("partial").style).toBe("dashed");
    expect(statusInfo("partial").tip).toMatch(/Storage overlap or indexing/);
    expect(statusInfo("supported").tip).toMatch(/Runtime execution isn't guaranteed/);
  });

  it("keeps only the words of a reason and only the file name of a path", () => {
    expect(cleanReasons(["app/cbl/X.cbl:1:X@95: unsupported SET", "app/cbl/X.cbl:1:X@99: unsupported SET", "arithmetic value not evaluated"]))
      .toEqual(["unsupported SET", "arithmetic value not evaluated"]);
    expect(fileName("app/app-authorization-ims-db2-mq/cbl/CBPAUP0C.cbl")).toBe("CBPAUP0C.cbl");
    expect(fileName("C:\\Users\\someone\\src\\X.cbl")).toBe("X.cbl");
    expect(lineLabel(ev(196, 199))).toBe("L196–199");
    expect(lineLabel(ev(280))).toBe("L280");
  });

  it("attaches a truncation finding only to its own edge", () => {
    const f: DfFinding = { source: A.id, target: B.id, sourceName: "A", targetName: "B", site: site(20), unit: "characters",
      sourceCapacity: 75, targetCapacity: 50, confidence: "inferred", reason: "" };
    expect(edgeFindings(eAB, [f])).toHaveLength(1);
    expect(edgeFindings(eBR, [f])).toHaveLength(0);
  });

  it("lists clashing names with their declaration", () => {
    const x = { ...v("X"), id: "x1" }, y = { ...v("X"), id: "x2", storage: "LINKAGE" }, z = v("X", "PGM2");
    expect([...clashKeys([x, y, z])]).toEqual(["PGM1/X"]);
  });

  it("shows no stats when the analysis is unavailable", () => {
    expect(statsLine({ available: false, status: "unavailable", revision: null, limitations: [], counts: {} })).toBeNull();
    expect(statsLine({ available: true, status: "ok", revision: "r", limitations: [], counts: { symbols: 2400, direct: 2114, definition_consistent_two_steps: 31 } }))
      .toBe("2,400 variables · 2,114 flows · 31 multi-step paths");
  });
});

describe("dynamic calls", () => {
  const call = (over: Partial<DfCall>): DfCall => ({
    site: site(196, "EXEC CICS XCTL PROGRAM ( X ) END-EXEC"), variable: "CDEMO-TO-PROGRAM", symbol: null, status: "resolved", target: "PGM2",
    confidence: "inferred", method: "static constant propagation", candidates: [], incomplete: false, reasons: [], definitions: [],
    assignments: {}, match: "", unknownId: null, expertTarget: null, conflict: false, existingCandidates: [], ...over,
  });

  it("labels a static result as inferred, never verified", () => {
    const c = callView(call({}));
    expect(c.badge).toBe("Inferred (static)");
    expect(c.target).toBe("PGM2");
  });

  it("puts an expert decision first and keeps the static suggestion below it", () => {
    const c = callView(call({ expertTarget: "PGM9" }));
    expect(c.badge).toBe("Expert verified");
    expect(c.target).toBe("PGM9");
    expect(c.staticTarget).toBe("PGM2");
  });

  it("keeps an incomplete candidate list unresolved and says so", () => {
    const c = callView(call({ status: "unresolved", target: null, incomplete: true }));
    expect(c.badge).toBe("Unresolved");
    expect(c.target).toBeNull();
    expect(c.incompleteNote).toBe("Not a complete list: other targets may exist.");
  });
});
