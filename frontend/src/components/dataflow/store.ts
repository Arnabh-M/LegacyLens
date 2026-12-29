import { create } from "zustand";

import { useLens } from "../../store/lens";
import type { Role } from "../../theme/labels";
import type { DfDirection } from "./types";

/** Kill switch: VITE_DATA_FLOW_UI=false hides the Variable Trace mode and Trace buttons. */
export const DATA_FLOW_UI: boolean = import.meta.env.VITE_DATA_FLOW_UI !== "false";

export type DfMode = "lineage" | "trace";
export type DfPick = { kind: "edge"; id: string } | { kind: "node"; id: string } | null;

/** Default Data Flow sub-mode by role: Architects start on System Lineage; Developers on Variable Trace. */
export function defaultDfMode(role: Role | null | undefined): DfMode {
  if (!DATA_FLOW_UI) return "lineage";
  return role === "developer" ? "trace" : "lineage";
}

interface DataFlowState {
  /** null = follow role default (Developer → trace, Architect/Business → lineage). */
  mode: DfMode | null;
  /** A scoped symbol id or a graph Field uid (the trace endpoint accepts both). */
  rootId: string | null;
  /** Where the root came from: a field uid may resolve to several programs (choices). */
  fromField: string | null;
  /** When browsing variables of a specific Program before picking one to trace. */
  programFilter: string | null;
  direction: DfDirection;
  depth: number;
  pick: DfPick;
  /** Index into the trace's `paths`; null = nothing highlighted. */
  path: number | null;
  setMode: (mode: DfMode) => void;
  openLineage: () => void;
  setOpen: (open: boolean) => void;
  traceSymbol: (id: string) => void;
  traceField: (fieldUid: string) => void;
  browseProgram: (program: string) => void;
  clearProgramFilter: () => void;
  setDirection: (d: DfDirection) => void;
  setDepth: (n: number) => void;
  setPick: (p: DfPick) => void;
  setPath: (i: number | null) => void;
  reset: () => void;
}

const CLEAR = { rootId: null, fromField: null, programFilter: null, pick: null, path: null } as const;

export const useDataFlow = create<DataFlowState>()((set) => ({
  mode: null,
  ...CLEAR,
  direction: "both",
  depth: 3,
  setMode: (mode) => set({ mode }),
  openLineage: () => {
    set({ mode: "lineage" });
    if (useLens.getState().lens !== "lineage") useLens.getState().setLens("lineage");
  },
  setOpen: (open) => {
    if (open) {
      set({ mode: "trace" });
      if (useLens.getState().lens !== "lineage") useLens.getState().setLens("lineage");
    } else if (useLens.getState().lens === "lineage") {
      useLens.getState().setLens("graph");
    }
  },
  traceSymbol: (rootId) => {
    set({ mode: "trace", rootId, fromField: null, pick: null, path: null });
    if (useLens.getState().lens !== "lineage") useLens.getState().setLens("lineage");
  },
  traceField: (fieldUid) => {
    set({ mode: "trace", rootId: fieldUid, fromField: fieldUid, programFilter: null, pick: null, path: null });
    if (useLens.getState().lens !== "lineage") useLens.getState().setLens("lineage");
  },
  browseProgram: (program) => {
    set({ mode: "trace", rootId: null, fromField: null, programFilter: program, pick: null, path: null });
    if (useLens.getState().lens !== "lineage") useLens.getState().setLens("lineage");
  },
  clearProgramFilter: () => set({ programFilter: null }),
  setDirection: (direction) => set({ direction, pick: null, path: null }),
  setDepth: (depth) => set({ depth: Math.min(5, Math.max(1, depth)), pick: null, path: null }),
  setPick: (pick) => set({ pick }),
  setPath: (path) => set({ path, pick: null }),
  reset: () => set({ ...CLEAR, direction: "both", depth: 3 }),
}));
