// UI feature flags, read in one place (docs/UI_REDESIGN_PLAN.md).
//
// VITE_UI_SCHEMATIC=true turns on the "Schematic" workspace: engineering-drawing look, resizable and
// collapsible panels, column impact map. false (the default) = the classic UI, exactly as before.
// Rollback: set it back to false (or remove it). Nothing else changes.
// The landing page and the connect screen are never affected by this flag.

export const UI_SCHEMATIC: boolean = import.meta.env.VITE_UI_SCHEMATIC === "true";

/** First-visit theme of the schematic workspace when the OS states no preference. */
export const SX_DEFAULT_THEME: "light" | "dark" = "light";
