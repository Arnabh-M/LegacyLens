// UI feature flags, read in one place (docs/UI_REDESIGN_PLAN.md).
//
// The classic workspace is the default. The "Schematic" workspace (engineering-drawing look, resizable
// and collapsible panels, column impact map) is opt-in: set VITE_UI_SCHEMATIC=true
// (e.g. in frontend/.env.development.local).
// The landing page and the connect screen are never affected by this flag.

export const UI_SCHEMATIC: boolean = import.meta.env.VITE_UI_SCHEMATIC === "true";

/** First-visit theme of the schematic workspace when the OS states no preference. */
export const SX_DEFAULT_THEME: "light" | "dark" = "light";
