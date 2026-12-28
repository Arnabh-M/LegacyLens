// Pure helpers for the Data Flow Explorer (unit-tested in dataflow.test.ts). No React, no fetches.

import type { DfCall, DfEdge, DfEvidence, DfFinding, DfPath, DfSummary, DfTrace, DfVariable } from "./types";

export type EdgeDir = "up" | "down" | "both";

/** Which side of the root each edge belongs to, taken only from the backend's paths. */
export function edgeDirections(trace: Pick<DfTrace, "paths">): Map<string, EdgeDir> {
  const out = new Map<string, EdgeDir>();
  for (const p of trace.paths) {
    for (const id of p.edges) {
      const had = out.get(id);
      out.set(id, had && had !== p.direction ? "both" : p.direction);
    }
  }
  return out;
}

/**
 * The variable names along one backend path, in flow order. Built only from the path's own ordered
 * edge ids: the client never chains edges itself (A→B plus B→C is not A→B→C).
 */
export function pathNames(path: DfPath, edges: Map<string, DfEdge>, nodes: Map<string, DfVariable>): string[] {
  const names: string[] = [];
  let last: string | null = null;
  for (const id of path.edges) {
    const e = edges.get(id);
    if (!e) continue;
    if (last !== e.source) names.push(nodes.get(e.source)?.name ?? "?");
    names.push(nodes.get(e.target)?.name ?? "?");
    last = e.target;
  }
  return names;
}

export const PATH_LABEL: Record<DfPath["status"], string> = {
  direct: "Direct step",
  "definition-consistent": "Possible lineage (definition-consistent)",
  potential: "Possible lineage, with a partial step",
};

export type LineStyle = "solid" | "dashed" | "dotted";

export interface StatusInfo {
  style: LineStyle;
  label: string;
  tip: string;
}

export const TIP = {
  direct: "Found in the COBOL source. Runtime execution isn't guaranteed.",
  partial: "Storage overlap or indexing may affect precision.",
  boundary: "Analysis stops here. More dependencies may exist.",
} as const;

/**
 * Line style per edge status (engine.py): supported and uncertain are real source dependencies
 * (solid); uncertain only means the value reaching it may be unknown. Partial = storage overlap or
 * indexing (dashed). Anything else is shown as unresolved (dotted).
 */
export function statusInfo(status: string): StatusInfo {
  switch (status) {
    case "supported": return { style: "solid", label: "Direct", tip: TIP.direct };
    case "uncertain": return { style: "solid", label: "Direct · value may vary", tip: `${TIP.direct} The value that reaches it may not be known statically.` };
    case "partial": return { style: "dashed", label: "Partial", tip: TIP.partial };
    default: return { style: "dotted", label: "Unresolved", tip: TIP.boundary };
  }
}

export const DASH: Record<LineStyle, string | undefined> = { solid: undefined, dashed: "5 3", dotted: "1.5 3" };

/** Backend reasons may start with a statement id ("<file>:1:PGM@104: unsupported SET"): keep the words. */
export function cleanReasons(reasons: string[]): string[] {
  const out = new Set<string>();
  for (const r of reasons) {
    const m = /@\d+:\s*(.+)$/.exec(r);
    out.add((m?.[1] ?? r).trim());
  }
  return [...out].filter(Boolean);
}

/** File name only: never a directory (local or repository). */
export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

export function lineLabel(ev: Pick<DfEvidence, "startLine" | "endLine">): string {
  return ev.endLine > ev.startLine ? `L${ev.startLine}–${ev.endLine}` : `L${ev.startLine}`;
}

/** The truncation findings that belong to this exact edge (same statement, same pair). */
export function edgeFindings(e: DfEdge, findings: DfFinding[]): DfFinding[] {
  return findings.filter((f) => f.site.id === e.site.id && f.source === e.source && f.target === e.target);
}

export function findingText(f: DfFinding): string {
  const diff = f.sourceCapacity - f.targetCapacity;
  return `${f.sourceName} (${f.sourceCapacity} ${f.unit}) → ${f.targetName} (${f.targetCapacity} ${f.unit}): up to ${diff} ${f.unit} may be lost`;
}

/** Compact live stats from /summary: "2,400 variables · 2,114 flows · 31 multi-step paths". */
export function statsLine(s: DfSummary | undefined): string | null {
  if (!s?.available) return null;
  const n = (k: string) => (typeof s.counts[k] === "number" ? (s.counts[k] as number) : null);
  const fmt = (v: number) => v.toLocaleString("en-US");
  const parts = [
    n("symbols") !== null ? `${fmt(n("symbols")!)} variables` : null,
    n("direct") !== null ? `${fmt(n("direct")!)} flows` : null,
    n("definition_consistent_two_steps") !== null ? `${fmt(n("definition_consistent_two_steps")!)} multi-step paths` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export type CallBadge = "Expert verified" | "Inferred (static)" | "Unresolved" | "External";

export interface CallView {
  badge: CallBadge;
  /** The target to show first: an expert decision always wins over the static suggestion. */
  target: string | null;
  /** The static suggestion, shown below an expert decision when they differ or both exist. */
  staticTarget: string | null;
  incompleteNote: string | null;
}

export function callView(c: DfCall): CallView {
  const staticTarget = c.status === "resolved" ? c.target : null;
  const incompleteNote = c.incomplete ? "Not a complete list: other targets may exist." : null;
  if (c.expertTarget) return { badge: "Expert verified", target: c.expertTarget, staticTarget, incompleteNote };
  if (c.status === "resolved") return { badge: "Inferred (static)", target: c.target, staticTarget: null, incompleteNote };
  if (c.status === "external") return { badge: "External", target: null, staticTarget: null, incompleteNote };
  return { badge: "Unresolved", target: null, staticTarget: null, incompleteNote };
}

/** Programs one trace spans (the program line appears on boxes only when there is more than one). */
export function programsOf(nodes: DfVariable[]): Set<string> {
  return new Set(nodes.map((n) => n.program));
}

/** Two results with the same name in the same program need their storage and declaration line. */
export function clashKeys(items: DfVariable[]): Set<string> {
  const seen = new Map<string, number>();
  for (const v of items) seen.set(`${v.program}/${v.name}`, (seen.get(`${v.program}/${v.name}`) ?? 0) + 1);
  return new Set([...seen].filter(([, n]) => n > 1).map(([k]) => k));
}
