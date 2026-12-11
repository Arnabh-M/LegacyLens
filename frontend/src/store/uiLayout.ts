import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { NodeLabel } from "../api/types";
import { SX_DEFAULT_THEME } from "../theme/flags";
import type { ThemeName } from "../theme/tokens";
import { safeStorage } from "./session";

/**
 * UI-only state of the schematic workspace (GRAPH_UI_PROMPT §8A): which panels are open, their sizes,
 * the schematic theme and the map filters. Separate from every data store, persisted on its own key.
 * Writes happen on toggle or at the end of a drag only (the caller decides), never per pixel.
 * Note: `legacylens.layout.v1` is already the graph store's node-position key, so this uses another.
 */
export type PanelId = "rail" | "right" | "drawer";
export type Sizes = Record<string, number>; // Panel id -> % of its group (the library's Layout)

export const PANEL_DEFAULTS = { rail: 208, right: 340, drawer: 178 } as const;

interface UiLayoutState {
  /** null = follow the OS (prefers-color-scheme), else the user's pick. */
  theme: ThemeName | null;
  collapsed: Record<PanelId, boolean>;
  /** The right panel stays open with nothing selected. */
  pinned: boolean;
  interpFolded: boolean;
  titleBlock: boolean;
  tourChipDismissed: boolean;
  /** Saved Group layouts, by group id. */
  layouts: Record<string, Sizes>;
  /** Map filters (left rail "Show", "Edge confidence", "Risk"): what is hidden. */
  hiddenTypes: NodeLabel[];
  hiddenConfidence: ("certain" | "inferred" | "unresolved")[];
  hiddenRisk: ("low" | "medium" | "high")[];
  setTheme: (t: ThemeName) => void;
  setCollapsed: (id: PanelId, v: boolean) => void;
  setPinned: (v: boolean) => void;
  setInterpFolded: (v: boolean) => void;
  setTitleBlock: (v: boolean) => void;
  dismissTourChip: () => void;
  saveLayout: (group: string, sizes: Sizes) => void;
  toggleType: (l: NodeLabel) => void;
  toggleConfidence: (c: "certain" | "inferred" | "unresolved") => void;
  toggleRisk: (r: "low" | "medium" | "high") => void;
  reset: () => void;
}

const initialCollapsed = (): Record<PanelId, boolean> => ({
  // GRAPH_UI_PROMPT §8: the rail starts collapsed on first visit so the graph gets the width.
  rail: true,
  right: true, // closed until something is selected
  drawer: false,
});

const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export const useUiLayout = create<UiLayoutState>()(
  persist(
    (set, get) => ({
      theme: null,
      collapsed: initialCollapsed(),
      pinned: false,
      interpFolded: false,
      titleBlock: true,
      tourChipDismissed: false,
      layouts: {},
      hiddenTypes: [],
      hiddenConfidence: [],
      hiddenRisk: [],
      setTheme: (theme) => set({ theme }),
      setCollapsed: (id, v) => { if (get().collapsed[id] !== v) set({ collapsed: { ...get().collapsed, [id]: v } }); },
      setPinned: (pinned) => set({ pinned }),
      setInterpFolded: (interpFolded) => set({ interpFolded }),
      setTitleBlock: (titleBlock) => set({ titleBlock }),
      dismissTourChip: () => set({ tourChipDismissed: true }),
      saveLayout: (group, sizes) => set({ layouts: { ...get().layouts, [group]: sizes } }),
      toggleType: (l) => set({ hiddenTypes: flip(get().hiddenTypes, l) }),
      toggleConfidence: (c) => set({ hiddenConfidence: flip(get().hiddenConfidence, c) }),
      toggleRisk: (r) => set({ hiddenRisk: flip(get().hiddenRisk, r) }),
      // Reset layout: panel sizes and open/closed states only (not the theme, not the tour chip).
      reset: () => set({ collapsed: initialCollapsed(), pinned: false, interpFolded: false, titleBlock: true, layouts: {} }),
    }),
    {
      name: "legacylens.panels.v1",
      version: 1,
      storage: safeStorage,
      // An old or corrupt value falls back to the defaults.
      migrate: () => ({}) as never,
      partialize: (s) => ({
        theme: s.theme, collapsed: s.collapsed, pinned: s.pinned, interpFolded: s.interpFolded, titleBlock: s.titleBlock,
        tourChipDismissed: s.tourChipDismissed, layouts: s.layouts,
        hiddenTypes: s.hiddenTypes, hiddenConfidence: s.hiddenConfidence, hiddenRisk: s.hiddenRisk,
      }),
    },
  ),
);

/** The theme the schematic workspace uses now. */
export function resolveSxTheme(pick: ThemeName | null): ThemeName {
  if (pick) return pick;
  if (typeof window !== "undefined" && window.matchMedia) {
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
    if (window.matchMedia("(prefers-color-scheme: light)").matches) return "light";
  }
  return SX_DEFAULT_THEME;
}
