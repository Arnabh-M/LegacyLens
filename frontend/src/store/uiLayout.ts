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

export const PANEL_DEFAULTS = { rail: 208, right: 360, drawer: 270 } as const;

interface UiLayoutState {
  /** null = follow the OS (prefers-color-scheme), else the user's pick. */
  theme: ThemeName | null;
  collapsed: Record<PanelId, boolean>;
  interpFolded: boolean;
  /** Show inline <kbd> shortcut hints in chrome (default false for clean UI). */
  showShortcutHints: boolean;
  /** Saved Group layouts, by group id. */
  layouts: Record<string, Sizes>;
  /** Map filters (left rail "Show", "Edge confidence", "Risk"): what is hidden. */
  hiddenTypes: NodeLabel[];
  hiddenConfidence: ("certain" | "inferred" | "unresolved")[];
  hiddenRisk: ("low" | "medium" | "high")[];
  setTheme: (t: ThemeName) => void;
  setCollapsed: (id: PanelId, v: boolean) => void;
  setInterpFolded: (v: boolean) => void;
  setShowShortcutHints: (v: boolean) => void;
  saveLayout: (group: string, sizes: Sizes) => void;
  toggleType: (l: NodeLabel) => void;
  toggleConfidence: (c: "certain" | "inferred" | "unresolved") => void;
  toggleRisk: (r: "low" | "medium" | "high") => void;
  resetFilters: () => void;
  reset: () => void;
}

const initialCollapsed = (): Record<PanelId, boolean> => ({
  // Start rail, right details, and impact drawer collapsed so the canvas leads.
  rail: true,
  right: true,
  drawer: true,
});

const flip = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export const useUiLayout = create<UiLayoutState>()(
  persist(
    (set, get) => ({
      theme: null,
      collapsed: initialCollapsed(),
      interpFolded: false,
      showShortcutHints: false,
      layouts: {},
      hiddenTypes: [],
      hiddenConfidence: [],
      hiddenRisk: [],
      setTheme: (theme) => set({ theme }),
      setCollapsed: (id, v) => { if (get().collapsed[id] !== v) set({ collapsed: { ...get().collapsed, [id]: v } }); },
      setInterpFolded: (interpFolded) => set({ interpFolded }),
      setShowShortcutHints: (showShortcutHints) => set({ showShortcutHints }),
      saveLayout: (group, sizes) => set({ layouts: { ...get().layouts, [group]: sizes } }),
      toggleType: (l) => set({ hiddenTypes: flip(get().hiddenTypes, l) }),
      toggleConfidence: (c) => set({ hiddenConfidence: flip(get().hiddenConfidence, c) }),
      toggleRisk: (r) => set({ hiddenRisk: flip(get().hiddenRisk, r) }),
      resetFilters: () => set({ hiddenTypes: [], hiddenConfidence: [], hiddenRisk: [] }),
      // Reset layout: panel sizes and open/closed states only (not the theme).
      reset: () => set({ collapsed: initialCollapsed(), interpFolded: false, layouts: {} }),
    }),
    {
      name: "legacylens.panels.v2",
      version: 2,
      storage: safeStorage,
      // An old or corrupt value falls back to the defaults.
      migrate: () => ({}) as never,
      partialize: (s) => ({
        theme: s.theme, collapsed: s.collapsed, interpFolded: s.interpFolded,
        showShortcutHints: s.showShortcutHints, layouts: s.layouts,
        hiddenTypes: s.hiddenTypes, hiddenConfidence: s.hiddenConfidence, hiddenRisk: s.hiddenRisk,
      }),
    },
  ),
);

/** The theme the schematic workspace uses now (defaults to calm dark UI unless the user picked light). */
export function resolveSxTheme(pick: ThemeName | null): ThemeName {
  return pick ?? SX_DEFAULT_THEME;
}
