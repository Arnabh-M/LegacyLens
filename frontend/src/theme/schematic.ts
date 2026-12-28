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
    paper: "#F6F8FA", grid: "#CBD5E1", surface: "#FFFFFF", surfaceAlt: "#EEF2F6",
    ink: "#0F172A", inkMuted: "#475569", hairline: "#CBD5E1",
    upstream: "#1D4ED8", downstream: "#C2410C",
    flag: "#EAB308", flagTint: "#FEF9C3", flagInk: "#0F172A",
    onFill: "#FFFFFF", fieldBg: "#0F172A", fieldFg: "#FFFFFF", fieldMuted: "#CBD5E1",
    warnText: "#854D0E", safeText: "#147035",
    brand: "#C2410C", brandText: "#9A3412", onBrand: "#FFFFFF",
  },
  dark: {
    paper: "#0B0E14", grid: "#1E2534", surface: "#12161F", surfaceAlt: "#1A202E",
    ink: "#EDF1F7", inkMuted: "#9AA5B5", hairline: "#242B3A",
    upstream: "#7BA4FF", downstream: "#FF8B66",
    flag: "#F0B429", flagTint: "#241E10", flagInk: "#0B0E14",
    onFill: "#0B0E14", fieldBg: "#EDF1F7", fieldFg: "#0B0E14", fieldMuted: "#475569",
    warnText: "#F5C242", safeText: "#4ADE80",
    brand: "#F97316", brandText: "#FB923C", onBrand: "#0B0E14",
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
