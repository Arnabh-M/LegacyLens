// Crash recovery guide helpers (D-084), pure and unit-tested.

import type { DataAtRisk, DataState, RecoveryGuide, StepStatus } from "../../api/types";
import { blocks, code, esc, heading, plural, table } from "../report/markdown";

export const STEP_TEXT: Record<StepStatus, string> = { done: "Completed", failed: "Failed", not_run: "Not run" };

/** Traffic-light colours (as --tone), the same tokens as the impact action plan. */
export const STEP_COLOR: Record<StepStatus, string> = {
  done: "var(--sx-safe-text, var(--ll-ok))", failed: "var(--ll-danger)", not_run: "var(--ll-muted, currentColor)",
};

export const DATA_TEXT: Record<DataState, { label: string; hint: string }> = {
  half_written: { label: "May be half-written", hint: "Written by the failed step: check and roll back before a rerun." },
  written: { label: "Already written", hint: "Finished steps wrote these: a full rerun could apply them twice." },
  not_written: { label: "Not produced this run", hint: "Steps that never ran write these: readers will see old data." },
};

export const DATA_ORDER: DataState[] = ["half_written", "written", "not_written"];

export interface TableRisk { tableId: string; table: string; sensitive: boolean; writers: string[]; evidence: string[] }

/** One entry per table in each state; writers and evidence merged. */
export function groupData(rows: DataAtRisk[], state: DataState): TableRisk[] {
  const by = new Map<string, TableRisk>();
  for (const d of rows.filter((r) => r.state === state)) {
    const t = by.get(d.tableId) ?? { tableId: d.tableId, table: d.table, sensitive: false, writers: [], evidence: [] };
    t.sensitive ||= d.sensitive;
    if (!t.writers.includes(d.writer)) t.writers.push(d.writer);
    if (d.evidence && !t.evidence.includes(d.evidence)) t.evidence.push(d.evidence);
    by.set(d.tableId, t);
  }
  return [...by.values()].sort((a, b) => a.table.localeCompare(b.table));
}

/** The failed step's name for headings: "STEP020 (ACCTRECN)" or just the program. */
export const failedLabel = (g: Pick<RecoveryGuide, "failedStep" | "failedProgram">) =>
  g.failedStep ? `${g.failedStep} (${g.failedProgram})` : g.failedProgram;

export function recoveryReport(g: RecoveryGuide, at: Date, database: string | null): string {
  const data = DATA_ORDER.flatMap((s) => groupData(g.dataAtRisk, s).map((t) => [
    esc(DATA_TEXT[s].label), code(t.table), t.sensitive ? "yes" : "", t.writers.map(code).join(", "), esc(t.evidence.join(", ")),
  ]));
  return blocks(
    heading(1, `Recovery guide: ${g.job}, ${failedLabel(g)} failed`),
    `Generated ${at.toISOString().slice(0, 16).replace("T", " ")} UTC${database ? ` from database ${code(database)}` : ""}. ` +
      "**Suggested, not a runbook: verify each step before running it.** Built only from links in the graph " +
      "(RUNS, WRITES, READS, CALLS); it can't know what was actually written before the crash.",
    g.signOff && `> **Sign-off:** ${esc(g.signOff)}`,
    heading(2, "Restart checklist (suggested)"),
    g.checklist.map((c, i) => `${i + 1}. ${esc(c.text)}${c.evidence.length ? ` _(evidence: ${esc(c.evidence.join(", "))})_` : ""}`).join("\n"),
    heading(2, `Steps · ${g.member ? code(g.member) : g.job}${g.schedule ? ` · ${esc(g.schedule)}` : ""}`),
    table(["Step", "Program", "Status", "Evidence"], g.steps.map((s) => [
      esc(s.step ?? "—"), code(s.program), STEP_TEXT[s.status], esc(s.evidence ?? ""),
    ])),
    heading(2, "Data at risk"),
    data.length ? table(["State", "Table", "Sensitive", "Written by", "Evidence"], data) : "No table writes traced.",
    heading(2, `Waiting downstream · ${plural(g.waiting.length, "program")}${g.truncated ? " (list cut at its cap)" : ""}`),
    g.waiting.length
      ? table(["Program", "Reads", "Other jobs", "Evidence"], g.waiting.map((w) => [
        code(w.program), w.tables.map(code).join(", "), esc(w.jobs.join(", ") || "—"), esc(w.evidence.slice(0, 3).join(", ")),
      ]))
      : "Nothing outside this job reads the affected tables.",
    heading(2, "Couldn't confirm"),
    g.unconfirmed.length
      ? g.unconfirmed.map((u) => `- ${code(u.program)}: ${esc(u.hint ?? "dynamic call")}${u.evidence ? ` (${esc(u.evidence)})` : ""}`).join("\n")
      : "Every call on these steps was traced.",
  );
}
