// "Schematic" design tokens (docs/GRAPH_UI_PROMPT.md §4). Additive: the classic THEMES in tokens.ts are
// untouched. These values are written as CSS variables on the schematic workspace's root element only
// (never on <html>), so the landing page and the connect screen keep their own look.

import type { ThemeName, Tokens } from "./tokens";

export interface SxTokens {
  paper: string; grid: string; surface: string; surfaceAlt: string;
  ink: string; inkMuted: string; hairline: string;
  upstream: string; downstream: string;
  flag: string; flagTint: string; flagInk: string;
  onFill: string; fieldBg: string; fieldFg: string; fieldMuted: string;
  /** Warning text (the flag yellow is too light to read as text on light paper). */
  warnText: string;
  /** "Safe" green text, used only by the action plan's green bucket (D-076). */
  safeText: string;
  /** LegacyLens orange, used as an accent only (logo, active role, focus, the question strip):
   * brand = fill or line, brandText = orange text on paper/surfaces, onBrand = text on a brand fill. */
  brand: string; brandText: string; onBrand: string;
}

export const SX: Record<ThemeName, SxTokens> = {
  light: {
    paper: "#EDEFF1", grid: "#DCE0E5", surface: "#FBFCFC", surfaceAlt: "#F6F7F8",
    ink: "#15202B", inkMuted: "#586470", hairline: "#C9CED4",
    upstream: "#2447C8", downstream: "#BE3412",
    flag: "#F2C230", flagTint: "#FFFBEA", flagInk: "#15202B",
    onFill: "#FFFFFF", fieldBg: "#15202B", fieldFg: "#FFFFFF", fieldMuted: "#B8C0C8",
    warnText: "#7A5600", safeText: "#1B6A40",
    brand: "#E8650F", brandText: "#A84507", onBrand: "#15202B",
  },
  dark: {
    paper: "#10151B", grid: "#1B222A", surface: "#161C23", surfaceAlt: "#141A20",
    ink: "#E6EAEE", inkMuted: "#93A0AD", hairline: "#2D3640",
    upstream: "#7D9BFF", downstream: "#FF8A63",
    flag: "#F2C230", flagTint: "#2A2411", flagInk: "#15202B",
    onFill: "#0E1318", fieldBg: "#E6EAEE", fieldFg: "#10151B", fieldMuted: "#4A5663",
    warnText: "#F2C230", safeText: "#5BD08E",
    brand: "#FF7A1A", brandText: "#FF9A4D", onBrand: "#10151B",
  },
};

export const SX_FONT = {
  sans: "'IBM Plex Sans', system-ui, sans-serif",
  mono: "'IBM Plex Mono', ui-monospace, monospace",
};

/** stroke-dasharray per confidence. */
export const SX_LINE = { certain: "", inferred: "5 3", unresolved: "1.5 3" } as const;

/** The classic token names, pointed at schematic values inside the workspace (old components keep
 * working and pick up the new look). Colour means direction in the drawing; the classic accent becomes
 * the LegacyLens orange, used sparingly for actions and the current choice. */
export function sxAliases(t: SxTokens): Tokens {
  return {
    canvas: t.paper, surface: t.surface, raised: t.surfaceAlt, border: t.hairline, borderStrong: t.inkMuted,
    text: t.ink, muted: t.inkMuted, accent: t.brand, onAccent: t.onBrand, accentText: t.brandText,
    info: t.upstream, ok: t.ink, warn: t.warnText, danger: t.downstream, edge: t.inkMuted,
    particleAccent: t.ink, particleBright: t.ink, techTextInk: t.ink, techTextAccent: t.ink,
    cursorGridAccent: t.ink, cursorGridInkDark: t.ink, cursorGridInkLight: t.ink,
  };
}

const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

/** Inline style for the workspace root: --sx-* (new) and --ll-* (aliased classic names). */
export function sxVars(name: ThemeName): Record<string, string> {
  const t = SX[name];
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(t)) vars[`--sx-${kebab(k)}`] = v;
  for (const [k, v] of Object.entries(sxAliases(t))) vars[`--ll-${kebab(k)}`] = v;
  vars["--sx-sans"] = SX_FONT.sans;
  vars["--sx-mono"] = SX_FONT.mono;
  return vars;
}

/** Text/fill pairs the contrast test checks in both themes (≥ 4.5:1 for text). */
export const SX_TEXT_PAIRS: { fg: keyof SxTokens; bg: keyof SxTokens }[] = [
  ...(["paper", "surface", "surfaceAlt"] as const).flatMap((bg) =>
    (["ink", "inkMuted", "upstream", "downstream", "warnText", "safeText", "brandText"] as const).map((fg) => ({ fg, bg }))),
  { fg: "onFill", bg: "upstream" }, { fg: "onFill", bg: "downstream" }, { fg: "onFill", bg: "ink" }, { fg: "onBrand", bg: "brand" },
  { fg: "fieldFg", bg: "fieldBg" }, { fg: "fieldMuted", bg: "fieldBg" },
  { fg: "flagInk", bg: "flag" }, { fg: "ink", bg: "flagTint" }, { fg: "inkMuted", bg: "flagTint" },
];
