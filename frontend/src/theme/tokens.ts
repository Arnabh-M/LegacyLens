// The single source of colour truth. CSS variables, Tailwind classes and the Cytoscape styles are
// all derived from these values, and contrast.test.ts checks every text/background pair (WCAG AA).
// Palette: "Unisys-inspired" (navy surfaces, orange accent, blue secondary), not official brand.

export type ThemeName = "dark" | "light";

export interface Tokens {
  canvas: string; // graph background
  surface: string; // panels, top bar
  raised: string; // cards, inputs, hovered rows
  border: string;
  borderStrong: string;
  text: string;
  muted: string; // secondary text: still >= 7:1 on surface
  accent: string; // primary buttons, selection, focus ring
  onAccent: string; // text on an accent background
  accentText: string; // accent used as text on surfaces
  info: string;
  ok: string;
  warn: string;
  danger: string;
  edge: string; // default line colour on the canvas
  particleAccent: string;
  particleBright: string;
  techTextInk: string;
  techTextAccent: string;
  cursorGridAccent: string;
  cursorGridInkDark: string;
  cursorGridInkLight: string;
}

export const THEMES: Record<ThemeName, Tokens> = {
  dark: {
    canvas: "#0A0E16",
    surface: "#111723",
    raised: "#1A2232",
    border: "#2A3550",
    borderStrong: "#5B6B8C",
    text: "#E8ECF4",
    muted: "#A9B4C9",
    accent: "#FF7A1A",
    onAccent: "#1A0D02",
    accentText: "#FF9A4D",
    info: "#5AB0FF",
    ok: "#3DDC97",
    warn: "#FFC24B",
    danger: "#FF6B6B",
    edge: "#7B8AA8",
    particleAccent: "#f97316",
    particleBright: "#ffffff",
    techTextInk: "#ea8b08",
    techTextAccent: "#ffffff",
    cursorGridAccent: "#f97316",
    cursorGridInkDark: "#ffffff",
    cursorGridInkLight: "#18181b",
  },
  light: {
    canvas: "#F4F6FA",
    surface: "#FFFFFF",
    raised: "#EEF1F7",
    border: "#CDD5E3",
    borderStrong: "#7D8AA3",
    text: "#111827",
    muted: "#3F4A5C",
    accent: "#C2500A",
    onAccent: "#FFFFFF",
    accentText: "#A8450A",
    info: "#1B63BE",
    ok: "#0F6B47",
    warn: "#7A5000",
    danger: "#B42828",
    edge: "#6B7A94",
    particleAccent: "#f97316",
    particleBright: "#ffffff",
    techTextInk: "#ea8b08",
    techTextAccent: "#ffffff",
    cursorGridAccent: "#f97316",
    cursorGridInkDark: "#ffffff",
    cursorGridInkLight: "#18181b",
  },
};

export const tokens = THEMES.dark;

/** Text colours and the backgrounds they may sit on. The contrast test walks this list. */
export const TEXT_PAIRS: { fg: keyof Tokens; bg: keyof Tokens; min: number }[] = [
  ...(["canvas", "surface", "raised"] as const).flatMap((bg) => [
    { fg: "text" as const, bg, min: 7 },
    { fg: "muted" as const, bg, min: bg === "surface" ? 7 : 4.5 },
    ...(["accentText", "info", "ok", "warn", "danger"] as const).map((fg) => ({ fg, bg, min: 4.5 })),
  ]),
  { fg: "onAccent", bg: "accent", min: 4.5 },
];

/** Non-text UI (borders of inputs, focus ring, lines on the canvas) needs 3:1 (WCAG 1.4.11). */
export const UI_PAIRS: { fg: keyof Tokens; bg: keyof Tokens; min: number }[] = [
  { fg: "borderStrong", bg: "surface", min: 3 },
  { fg: "accent", bg: "surface", min: 3 },
  { fg: "accent", bg: "canvas", min: 3 },
  { fg: "edge", bg: "canvas", min: 3 },
];

/** Write the tokens as CSS variables (`--ll-canvas`, ...) that Tailwind's theme points at. */
export function applyTheme(name: ThemeName, root: HTMLElement = document.documentElement): void {
  const t = THEMES[name];
  for (const [key, value] of Object.entries(t)) {
    root.style.setProperty(`--ll-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`, value);
  }
  root.dataset.theme = name;
  root.style.colorScheme = name;
}
