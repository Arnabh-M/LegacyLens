import { create } from "zustand";

import { openImpactStream } from "../api/stream";
import type {
  ChangeType, GraphEdge, GraphNode, ImpactDirection, ImpactSummaryEvent, NodeLabel, UnresolvedCall, VerifiedCall,
} from "../api/types";
import { emptyLayout, placeBand, type ImpactLayout } from "../components/impact/layout";

/** At most this many nodes on the impact map (the 150 cap, minus room for "?" stubs). */
export const IMPACT_LIMIT = 140;

export interface ImpactParams {
  startId: string;
  startLabel: NodeLabel;
  startName: string;
  direction: ImpactDirection;
  depth: number; // 1..5 (field mode uses at most 3)
  includeInferred: boolean;
  changeType: ChangeType; // field mode only
  newPic: string; // field mode only, e.g. "9(12)"
}

export type ImpactStatus = "running" | "done" | "error" | "cancelled";

interface ImpactState {
  /** null = impact mode is off (the exploration map shows). */
  params: ImpactParams | null;
  status: ImpactStatus;
  hop: number;
  of: number;
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
  layout: ImpactLayout;
  unresolved: UnresolvedCall[];
  /** Calls an expert resolved (D-078), made by programs in this result. */
  verified: VerifiedCall[];
  result: ImpactSummaryEvent | null;
  error: string | null;
  truncated: boolean;
  /** The impact map animates to these ids when `focus.n` changes. */
  focus: { ids: string[]; n: number };
  start: (start: Pick<GraphNode, "id" | "label" | "name">, patch?: Partial<ImpactParams>) => void;
  update: (patch: Partial<ImpactParams>) => void;
  cancel: () => void;
  exit: () => void;
  focusOn: (ids: string[]) => void;
}

let close: (() => void) | null = null;
let runId = 0;

export const isFieldMode = (p: Pick<ImpactParams, "startLabel"> | null) => p?.startLabel === "Field";

export const useImpact = create<ImpactState>()((set, get) => {
  function run(params: ImpactParams) {
    close?.();
    const id = ++runId;
    const field = isFieldMode(params);
    const startNode: GraphNode = { id: params.startId, label: params.startLabel, name: params.startName, props: {}, hop: 0 };
    set({
      params, status: "running", hop: 0, of: field ? Math.min(params.depth, 3) : params.depth,
      nodes: { [params.startId]: startNode }, edges: {}, layout: emptyLayout(params.startId),
      unresolved: [], verified: [], result: null, error: null, truncated: false,
    });
    const live = () => id === runId; // ignore events from a run that was replaced or cancelled
    const add = (nodes: GraphNode[], edges: GraphEdge[]) => {
      const s = get();
      set({
        nodes: { ...s.nodes, ...Object.fromEntries(nodes.map((n) => [n.id, n])) },
        edges: { ...s.edges, ...Object.fromEntries(edges.map((e) => [e.id, e])) },
        layout: placeBand(s.layout, nodes),
      });
      get().focusOn([]);
    };
    close = openImpactStream({
      nodeId: params.startId, direction: params.direction, maxDepth: field ? Math.min(params.depth, 3) : params.depth,
      includeInferred: params.includeInferred, limit: IMPACT_LIMIT,
      ...(field ? { changeType: params.changeType, newPic: params.newPic } : {}),
    }, {
      hop: (e) => { if (!live()) return; set({ hop: e.hop, of: e.of, truncated: e.truncated }); add(e.nodes, e.edges); },
      unresolved: (e) => { if (!live()) return; set({ unresolved: e.unresolved, verified: e.verified ?? [] }); add(e.nodes, e.edges); },
      summary: (e) => {
        if (!live()) return;
        // The start node in the summary has its full properties (risk, summary text, ...).
        set({ result: e, truncated: e.truncated, nodes: { ...get().nodes, [e.start.id]: e.start } });
      },
      done: () => { if (live()) { set({ status: "done" }); close = null; } },
      error: (message) => { if (live()) { set({ status: "error", error: message }); close = null; } },
    });
  }

  return {
    params: null, status: "done", hop: 0, of: 0, nodes: {}, edges: {}, layout: emptyLayout(""),
    unresolved: [], verified: [], result: null, error: null, truncated: false, focus: { ids: [], n: 0 },
    start: (start, patch = {}) => run({
      direction: "both", depth: 3, includeInferred: true, changeType: "length", newPic: "",
      ...(get().params ?? {}), // keep the user's last settings when tracing from another node
      ...patch, startId: start.id, startLabel: start.label, startName: start.name,
    }),
    update: (patch) => { const p = get().params; if (p) run({ ...p, ...patch }); },
    cancel: () => {
      if (get().status !== "running") return;
      runId++;
      close?.();
      close = null;
      set({ status: "cancelled" });
    },
    exit: () => { runId++; close?.(); close = null; set({ params: null }); },
    focusOn: (ids) => set({ focus: { ids, n: get().focus.n + 1 } }),
  };
});
