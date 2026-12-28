import { create } from "zustand";

import { useLens } from "../../store/lens";
import type { DfDirection } from "./types";

/** Kill switch: VITE_DATA_FLOW_UI=false hides the explorer, its tab and the Trace button. */
export const DATA_FLOW_UI: boolean = import.meta.env.VITE_DATA_FLOW_UI !== "false";

export type DfPick = { kind: "edge"; id: string } | { kind: "node"; id: string } | null;

interface DataFlowState {
  open: boolean;
  /** A scoped symbol id or a graph Field uid (the trace endpoint accepts both). */
  rootId: string | null;
  /** Where the root came from: a field uid may resolve to several programs (choices). */
  fromField: string | null;
  direction: DfDirection;
  depth: number;
  pick: DfPick;
  /** Index into the trace's `paths`; null = nothing highlighted. */
  path: number | null;
  setOpen: (open: boolean) => void;
  traceSymbol: (id: string) => void;
  traceField: (fieldUid: string) => void;
  setDirection: (d: DfDirection) => void;
  setDepth: (n: number) => void;
  setPick: (p: DfPick) => void;
  setPath: (i: number | null) => void;
  reset: () => void;
}

const CLEAR = { rootId: null, fromField: null, pick: null, path: null } as const;

export const useDataFlow = create<DataFlowState>()((set) => ({
  open: false,
  ...CLEAR,
  direction: "both",
  depth: 3,
  setOpen: (open) => set({ open }),
  traceSymbol: (rootId) => set({ open: true, rootId, pick: null, path: null }),
  traceField: (fieldUid) => set({ open: true, rootId: fieldUid, fromField: fieldUid, pick: null, path: null }),
  setDirection: (direction) => set({ direction, pick: null, path: null }),
  setDepth: (depth) => set({ depth: Math.min(5, Math.max(1, depth)), pick: null, path: null }),
  setPick: (pick) => set({ pick }),
  setPath: (path) => set({ path, pick: null }),
  reset: () => set({ ...CLEAR, direction: "both", depth: 3 }),
}));

// Any lens switch (tab click, keys 1–5, the tour, "show on map") closes the explorer, so exactly one
// view owns the canvas. The explorer keeps its trace, so reopening it is instant.
useLens.subscribe(() => {
  if (useDataFlow.getState().open) useDataFlow.setState({ open: false });
});
