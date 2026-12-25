// Pure helpers, Markdown/JSON formatters, and dialog state for Junk Finder & Audit Log (Item 7).

import { create } from "zustand";

import type { AuditLogResponse, OrphanItem, OrphanKind, OrphansResponse } from "../../api/types";
import { blocks, code, esc, heading, table } from "../report/markdown";

export type AuditTab = "orphans" | "audit";

export const useAuditDialog = create<{
  open: boolean;
  tab: AuditTab;
  openTo: (tab?: AuditTab) => void;
  close: () => void;
  setTab: (tab: AuditTab) => void;
}>()((set) => ({
  open: false,
  tab: "orphans",
  openTo: (tab = "orphans") => set({ open: true, tab }),
  close: () => set({ open: false }),
  setTab: (tab) => set({ tab }),
}));

export function filterOrphans(items: OrphanItem[], kind: OrphanKind, query: string): OrphanItem[] {
  const q = query.trim().toLowerCase();
  return items.filter((it) => {
    if (kind === "programs" && it.label !== "Program") return false;
    if (kind === "fields" && it.label !== "Field") return false;
    if (kind === "copybooks" && it.label !== "Copybook") return false;
    if (!q) return true;
    return it.name.toLowerCase().includes(q) || it.note.toLowerCase().includes(q);
  });
}

export function orphansMarkdown(data: OrphansResponse, at: Date): string {
  const rows = data.items.map((it) => [
    esc(it.label),
    code(it.name),
    esc(it.domain ?? it.copybook ?? "—"),
    it.mayBeDynamic ? "check dynamic call" : "unreferenced",
    esc(it.note),
  ]);
  return blocks(
    heading(1, "LegacyLens Junk Finder Report (Dead-Code Candidates)"),
    `Generated ${at.toISOString().slice(0, 16).replace("T", " ")} UTC. ` +
      `Programs: **${data.counts.programs}**, Fields: **${data.counts.fields}**, Copybooks: **${data.counts.copybooks}**.`,
    rows.length
      ? table(["Type", "Name", "Scope", "Status", "Note"], rows)
      : "No unreferenced items found.",
  );
}

export function auditLogMarkdown(data: AuditLogResponse, at: Date): string {
  const verifiedRows = data.verifiedCalls.map((v) => [
    code(v.source), code(v.target), code(v.hint),
    v.evidence ? code(v.evidence) : "—",
    esc(v.expert), code(v.verifiedAt), esc(v.reason),
  ]);
  const eventRows = data.events.map((e) => [
    code(e.timestamp), esc(e.kind), code(e.target), esc(e.tier ?? "—"), esc(e.summary),
  ]);
  return blocks(
    heading(1, "LegacyLens Compliance & Audit Log"),
    `Generated ${at.toISOString().slice(0, 16).replace("T", " ")} UTC. ` +
      `Expert-verified calls: **${data.summary.verifiedCount}**, Recent analytical events: **${data.summary.eventCount}**.`,
    heading(2, `Expert-verified calls (${data.verifiedCalls.length})`),
    verifiedRows.length
      ? table(["From", "To", "Call", "Evidence", "Expert", "Verified at", "Reason"], verifiedRows)
      : "No expert-verified calls in the graph.",
    heading(2, `Recent analytical events (${data.events.length})`),
    eventRows.length
      ? table(["Timestamp", "Kind", "Target", "Tier", "Summary"], eventRows)
      : "No analytical events recorded in this session.",
  );
}
