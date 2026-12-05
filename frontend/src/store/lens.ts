import { create } from "zustand";

export type LensId = "graph" | "table" | "matrix" | "lineage" | "cards";
/** How the Matrix and Cards lenses group things: by business area, or by Louvain cluster. */
export type GroupBy = "area" | "cluster";

export const LENS_IDS: LensId[] = ["graph", "table", "matrix", "lineage", "cards"];

interface LensState {
  lens: LensId;
  groupBy: GroupBy;
  /** Matrix: null = modules × modules; a module id = the programs inside it. */
  matrixModule: string | null;
  setLens: (lens: LensId) => void;
  setGroupBy: (groupBy: GroupBy) => void;
  setMatrixModule: (id: string | null) => void;
}

export const useLens = create<LensState>()((set) => ({
  lens: "graph",
  groupBy: "area",
  matrixModule: null,
  setLens: (lens) => set({ lens }),
  setGroupBy: (groupBy) => set({ groupBy }),
  setMatrixModule: (matrixModule) => set({ matrixModule }),
}));
