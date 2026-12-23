// UI feature flags, read in one place (docs/UI_REDESIGN_PLAN.md).
//
// The "Schematic" workspace (engineering-drawing look, resizable and collapsible panels, column impact
// map) is ON by default, so everyone who pulls the repo sees it without a local .env file.
// Rollback to the classic UI: set VITE_UI_SCHEMATIC=false (e.g. in frontend/.env.development.local).
// The landing page and the connect screen are never affected by this flag.

export const UI_SCHEMATIC: boolean = import.meta.env.VITE_UI_SCHEMATIC !== "false";

/** First-visit theme of the schematic workspace when the OS states no preference. */
export const SX_DEFAULT_THEME: "light" | "dark" = "light";
