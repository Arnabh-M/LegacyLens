// Dependency matrix helpers (pure, unit-tested): row order, groups, cell lookup, shading.

import type { MatrixCell, MatrixRow } from "../../api/types";
import type { GroupBy } from "../../store/lens";
import type { LensResult } from "./result";

export interface Group { name: string; start: number; count: number }

export const groupName = (r: MatrixRow, by: GroupBy): string =>
  by === "cluster" ? (r.cluster === null ? "No cluster" : `Cluster ${r.cluster + 1}`) : r.group;

/** Rows sorted into groups (business area or cluster), then by name; plus where each group starts. */
export function orderRows(rows: MatrixRow[], by: GroupBy): { rows: MatrixRow[]; groups: Group[] } {
  const key = (r: MatrixRow) => (by === "cluster" ? String(r.cluster ?? 999).padStart(4, "0") : r.group);
  const sorted = [...rows].sort((a, b) => key(a).localeCompare(key(b)) || a.name.localeCompare(b.name));
  const groups: Group[] = [];
  sorted.forEach((r, i) => {
    const name = groupName(r, by);
    const last = groups[groups.length - 1];
    if (last && last.name === name) last.count++;
    else groups.push({ name, start: i, count: 1 });
  });
  return { rows: sorted, groups };
}

export const cellKey = (source: string, target: string) => `${source}|${target}`;

export function cellMap(cells: MatrixCell[]): Map<string, MatrixCell> {
  return new Map(cells.map((c) => [cellKey(c.source, c.target), c]));
}

/** Cell shade 0.15..1 on a square-root scale, so light dependencies are still visible. */
export function shade(weight: number, max: number): number {
  if (weight <= 0 || max <= 0) return 0;
  return 0.15 + 0.85 * Math.sqrt(weight / max);
}

/** The modules the result touches: module nodes themselves, and the module of every program. */
export function modulesOf(r: LensResult): Set<string> {
  const out = new Set<string>();
  for (const n of r.nodes) {
    if (n.label === "Module") out.add(n.id);
    const m = n.props.module;
    if (n.label === "Program" && typeof m === "string") out.add(`Module:${m}`);
  }
  return out;
}

/** At program level: the programs of the result that are inside this module. */
export function programsOf(r: LensResult): Set<string> {
  return new Set(r.nodes.filter((n) => n.label === "Program").map((n) => n.id));
}

/** One sentence for a cell's tooltip and screen readers. */
export function cellText(c: MatrixCell, from: string, to: string): string {
  const parts = [`${c.certain} certain`];
  if (c.inferred) parts.push(`${c.inferred} inferred`);
  if (c.unresolved) parts.push(`${c.unresolved} unresolved`);
  return `${from} depends on ${to}: ${c.weight} link${c.weight === 1 ? "" : "s"} (${parts.join(", ")})`;
}
