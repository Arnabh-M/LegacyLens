import { create } from "zustand";

import type { GraphEdge } from "../api/types";
import { emptyView, type Offsets, type View } from "../components/graph/model";

const LAYOUT_KEY = "legacylens.layout.v1";

interface SavedLayout { top: Record<string, { x: number; y: number }>; offsets: Offsets }

function loadLayout(): SavedLayout {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    if (raw) return JSON.parse(raw) as SavedLayout;
  } catch { /* storage unavailable or corrupt: start fresh */ }
  return { top: {}, offsets: {} };
}

export function saveLayout(layout: SavedLayout): void {
  try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout)); } catch { /* ignore */ }
}

export function clearLayout(): void {
  try { localStorage.removeItem(LAYOUT_KEY); } catch { /* ignore */ }
}

interface GraphState {
  view: View;
  /** Lines between nodes on screen. Domain-level DEPENDS_ON (from the overview) is kept apart. */
  edges: Record<string, GraphEdge>;
  overviewEdges: GraphEdge[];
  selected: string | null;
  /** The lens animates to these ids when `focus.n` changes. */
  focus: { ids: string[]; n: number };
  layout: SavedLayout;
  setView: (view: View) => void;
  setEdges: (edges: GraphEdge[]) => void;
  setOverviewEdges: (edges: GraphEdge[]) => void;
  select: (id: string | null) => void;
  focusOn: (ids: string[]) => void;
  remember: (patch: Partial<SavedLayout>) => void;
  reset: () => void;
}

export const useGraph = create<GraphState>()((set, get) => ({
  view: emptyView(),
  edges: {},
  overviewEdges: [],
  selected: null,
  focus: { ids: [], n: 0 },
  layout: loadLayout(),
  setView: (view) => set({ view }),
  setEdges: (edges) => set({ edges: Object.fromEntries(edges.map((e) => [e.id, e])) }),
  setOverviewEdges: (overviewEdges) => set({ overviewEdges }),
  select: (selected) => set({ selected }),
  focusOn: (ids) => set({ focus: { ids, n: get().focus.n + 1 } }),
  remember: (patch) => {
    const layout = { ...get().layout, ...patch };
    set({ layout });
    saveLayout(layout);
  },
  reset: () => set({ view: emptyView(), edges: {}, selected: null }),
}));

/** All lines to draw: real relationships plus the overview's domain links when both ends show. */
export function visibleEdges(s: Pick<GraphState, "view" | "edges" | "overviewEdges">): GraphEdge[] {
  const on = (id: string) => Boolean(s.view.nodes[id]);
  return [
    ...s.overviewEdges.filter((e) => on(e.source) && on(e.target)),
    ...Object.values(s.edges).filter((e) => on(e.source) && on(e.target)),
  ];
}
