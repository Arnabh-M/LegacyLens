// Glue between the stores and the pure report builders: what each Export menu offers.

import { create } from "zustand";

import { useAsk } from "../../store/ask";
import { useImpact } from "../../store/impact";
import { useSession } from "../../store/session";
import { answerReport } from "./answer";
import { fileName, isoDay } from "./markdown";
import { impactReport, isField, testScopeReport, type ImpactReportInput } from "./report";

export interface Report { title: string; file: string; text: string }
export interface ExportItem { id: string; label: string; hint: string; build: () => Report | null }

/** The report shown in the preview dialog (null = closed). */
export const useReport = create<{ report: Report | null; show: (r: Report | null) => void }>()((set) => ({
  report: null,
  show: (report) => set({ report }),
}));

function impactInput(): ImpactReportInput | null {
  const s = useImpact.getState();
  if (!s.params || !s.result) return null;
  const session = useSession.getState();
  return {
    params: s.params, result: s.result, nodes: Object.values(s.nodes), edges: Object.values(s.edges),
    unresolved: s.unresolved, truncated: s.truncated, role: session.role ?? "architect", at: new Date(),
    database: session.connection?.database ?? null,
  };
}

export const IMPACT_EXPORTS: ExportItem[] = [
  { id: "report", label: "Impact report", hint: "Summary, checklist, test scope, what we couldn't resolve, evidence",
    build: () => {
      const i = impactInput();
      if (!i) return null;
      const kind = isField(i.result) ? `${i.params.changeType}-change` : `impact-${i.params.direction}`;
      return { title: "Impact report", file: fileName("impact", i.params.startName, kind, isoDay(i.at)), text: impactReport(i) };
    } },
  { id: "scope", label: "Test scope", hint: "For testers: jobs to re-run, programs to retest, calls to check by hand",
    build: () => {
      const i = impactInput();
      if (!i) return null;
      return { title: "Test scope", file: fileName("test-scope", i.params.startName, isoDay(i.at)), text: testScopeReport(i) };
    } },
];

export const ANSWER_EXPORTS: ExportItem[] = [
  { id: "answer", label: "Answer with its query", hint: "The question, the answer, every result and the exact Cypher",
    build: () => {
      const a = useAsk.getState();
      if (!a.answer) return null;
      const session = useSession.getState();
      const at = new Date();
      return {
        title: "Answer", file: fileName("answer", a.answer.intent, isoDay(at)),
        text: answerReport({ question: a.question, card: a.card, answer: a.answer, role: session.role ?? "architect", at, database: session.connection?.database ?? null }),
      };
    } },
];

/** Save text as a .md file (the browser's normal download). */
export function download(r: Report) {
  const url = URL.createObjectURL(new Blob([r.text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = r.file;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
