// The 60-second tour (BUILD_PLAN §15 Phase 9, D-069): the demo story, driven in the real app.
// Text and targets are pure (unit-tested); `enter` moves the app to the step's state.

import type { FieldCounts } from "../../api/types";
import { useAsk } from "../../store/ask";
import { useGraph } from "../../store/graph";
import { useImpact } from "../../store/impact";
import { useLens } from "../../store/lens";
import type { GraphActions } from "../graph/useGraphActions";

export const TOUR_QUESTION = "What is affected if CUST-ACCT-NO changes length?";
export const TOUR_PROGRAM = "Program:ACCTUPD";

/** Live numbers the text quotes, so the tour is right on any dataset (the demo's are 25/3/6/4/2). */
export interface TourCtx {
  counts: FieldCounts | null;
  risk: number | null; // ACCTUPD's risk score
}

export interface TourStep {
  id: string;
  /** CSS selector of what to spotlight (`[data-tour=…]`); null = a centred card. */
  target: string | null;
  title: string;
  body: (ctx: TourCtx) => string;
  /** Puts the app into this step's state; resolves when it is there (bounded by the tour). */
  enter?: (actions: GraphActions) => Promise<void>;
}

/** Resolves when `check()` is true; rejects after `ms` (the tour then says it's slow). */
export function until(check: () => boolean, ms = 20_000, every = 100): Promise<void> {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const tick = () => {
      if (check()) resolve();
      else if (Date.now() - t0 > ms) reject(new Error("slow"));
      else setTimeout(tick, every);
    };
    tick();
  });
}

export function impactText({ counts }: TourCtx): string {
  if (!counts) return "The blast radius arrives hop by hop: what uses the data item, then the tables it reaches, then the jobs that run them.";
  const s = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  return `${s(counts.programsUsing, "program")} use it (${counts.programsIncludeOnly} more only include its copybook), `
    + `${s(counts.tables, "table")}, ${s(counts.rules, "business rule")} and ${s(counts.jobs, "scheduled job")}. `
    + "Blue is upstream, orange downstream; dashed lines are inferred, not seen directly. "
    + (counts.unresolved ? `${s(counts.unresolved, "call")} could only be resolved at run time, and the drawer says so.` : "");
}

export const STEPS: TourStep[] = [
  {
    id: "welcome", target: null, title: "A 60-second tour",
    body: () => "We'll follow one real change through the bank's COBOL code: making the customer account number "
      + "(CUST-ACCT-NO) longer. The app does each step for you; you just press Next.",
  },
  {
    id: "map", target: "[data-tour=map]", title: "The whole bank on one map",
    body: () => "Each bubble is a business area. Bigger means more programs; a red glow means a high-risk program inside. "
      + "Double-click a bubble to open it: area, then program group, then program, then its steps.",
    enter: async (actions) => {
      useAsk.getState().close();
      useImpact.getState().exit();
      useGraph.getState().select(null);
      useLens.getState().setLens("graph");
      if (!Object.keys(useGraph.getState().view.nodes).length) await actions.loadOverview();
    },
  },
  {
    id: "ask", target: "[data-tour=ask]", title: "Ask in plain English",
    body: () => `We asked: “${TOUR_QUESTION}” No query language needed.`,
    enter: async () => { await useAsk.getState().ask(TOUR_QUESTION); },
  },
  {
    id: "card", target: "[data-tour=card]", title: "First, what we understood",
    body: () => "Before anything runs: the item we matched (a data item in copybook CUSTREC) and the vetted question "
      + "it fits, not AI guesswork. The exact database query is one click away.",
    enter: async () => {
      await until(() => useAsk.getState().card !== null || useAsk.getState().status === "error");
      const a = useAsk.getState();
      if (a.status === "error") throw new Error(a.error ?? "The question didn't go through.");
    },
  },
  {
    id: "impact", target: "[data-tour=impact]", title: "The blast radius", body: impactText,
    enter: () => until(() => useImpact.getState().params !== null && useImpact.getState().status !== "running"),
  },
  {
    id: "table", target: "[data-tour=lenses]", title: "The same result, as a ranked table",
    body: () => "Riskiest first, with what must change and what must be retested. "
      + "These tabs show one result five ways; keys 1 to 5 switch between them.",
    enter: async () => useLens.getState().setLens("table"),
  },
  {
    id: "lineage", target: "[data-tour=lenses]", title: "How the data flows",
    body: () => "From the data item, through the programs that use it, into the tables they write and the jobs that run them.",
    enter: async () => useLens.getState().setLens("lineage"),
  },
  {
    id: "details", target: "[data-tour=details]", title: "Why is ACCTUPD risky?",
    body: ({ risk }) => `Click anything to see it in plain English: here ACCTUPD, ${risk === null ? "with its risk score" : `risk ${risk} of 100`}, `
      + "broken into the factors that produced it. Explain writes a summary where every sentence cites the code it's based on.",
    enter: async () => {
      useLens.getState().setLens("graph");
      useGraph.getState().select(TOUR_PROGRAM);
      useImpact.getState().focusOn([TOUR_PROGRAM]);
    },
  },
  {
    id: "export", target: "[data-tour=impact-actions]", title: "Take it with you",
    body: () => "Export the impact report or the test scope as Markdown for the change ticket, and follow the suggested "
      + "next questions under the summary. That's the tour: explore from here, or press Back to map.",
  },
];
