import { create } from "zustand";

import { errorText } from "../api/client";
import { api } from "../api/endpoints";
import type { AskAnswer, AskResponse, ChangeType, ParamValue } from "../api/types";
import { answerMap, impactStart, type AnswerMap } from "../components/ask/answer";
import { emptyLayout } from "../components/impact/layout";
import { useImpact } from "./impact";
import { useSession } from "./session";

export type AskStatus = "idle" | "asking" | "ready" | "running" | "done" | "error";

interface AskState {
  question: string;
  status: AskStatus;
  /** The interpretation card (null = no question asked, nothing shown). */
  card: AskResponse | null;
  /** The answer drawn on the answer map (null for impact questions: the impact map shows those). */
  answer: AskAnswer | null;
  map: AnswerMap;
  error: string | null;
  choices: Record<string, string>;
  focus: { ids: string[]; n: number };
  ask: (question: string, choices?: Record<string, string>) => Promise<void>;
  /** The user picked another match for a phrase of the question: ask again with that choice. */
  pick: (text: string, id: string) => Promise<void>;
  run: (edits?: Record<string, ParamValue>) => Promise<void>;
  close: () => void;
  focusOn: (ids: string[]) => void;
}

const EMPTY: AnswerMap = { startId: "", nodes: {}, edges: {}, layout: emptyLayout("") };
let seq = 0; // a newer question or run makes older responses stale
let openedImpact = false; // the impact map on screen was opened by a question (so a new one closes it)

/** A new question replaces the old answer: never show results under a card they don't belong to. */
function clearOld(): Pick<AskState, "answer" | "map"> {
  if (openedImpact) { useImpact.getState().exit(); openedImpact = false; }
  return { answer: null, map: EMPTY };
}

export const useAsk = create<AskState>()((set, get) => ({
  question: "", status: "idle", card: null, answer: null, map: EMPTY, error: null, choices: {},
  focus: { ids: [], n: 0 },

  ask: async (question, choices = {}) => {
    const q = question.trim();
    if (q.length < 2) return;
    const id = ++seq;
    set({ question: q, status: "asking", error: null, choices, card: get().question === q ? get().card : null, ...clearOld() });
    try {
      const role = useSession.getState().role ?? "architect";
      const card = await api.ask({ question: q, role, choices });
      if (id !== seq) return;
      set({ card, status: "ready" });
      if (card.autoRun && card.queryToken) await get().run();
    } catch (err) {
      if (id === seq) set({ status: "error", error: errorText(err) });
    }
  },

  pick: (text, chosen) => get().ask(get().question, { ...get().choices, [text]: chosen }),

  run: async (edits) => {
    const card = get().card;
    if (!card?.queryToken || !card.intent) return;
    if (card.runAs === "impact") {
      // Impact questions open the Phase 4 impact map, streaming hop by hop.
      const start = impactStart({ ...card, params: { ...card.params, ...edits } });
      if (!start) return;
      set({ answer: null, map: EMPTY, status: "done", card: { ...card, params: { ...card.params, ...edits } } });
      openedImpact = true;
      useImpact.getState().start(start.node, {
        ...(start.changeType ? { changeType: start.changeType as ChangeType } : {}),
        newPic: start.newPic ?? "",
      });
      return;
    }
    const id = ++seq;
    set({ status: "running", error: null });
    try {
      const answer = await api.askRun({ queryToken: card.queryToken, ...(edits ? { params: edits } : {}) });
      if (id !== seq) return;
      useImpact.getState().exit(); // the answer map takes over the canvas
      openedImpact = false;
      const params = Object.fromEntries(Object.entries(answer.params).filter(([k]) => !k.startsWith("_")));
      const spec = card.paramSpec.map((p) => ({ ...p, value: (params[p.name] as ParamValue | undefined) ?? p.value }));
      set({
        answer, map: answerMap(answer), status: "done",
        card: { ...card, params, paramSpec: spec, cypher: answer.cypher, interpretation: answer.interpretation || card.interpretation },
      });
      get().focusOn([]);
    } catch (err) {
      if (id === seq) set({ status: "error", error: errorText(err) });
    }
  },

  close: () => { seq++; set({ ...clearOld(), question: "", status: "idle", card: null, answer: null, map: EMPTY, error: null, choices: {} }); },
  focusOn: (ids) => set({ focus: { ids, n: get().focus.n + 1 } }),
}));
