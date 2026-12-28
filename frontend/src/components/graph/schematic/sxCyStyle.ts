// Cytoscape stylesheet for the overview in the schematic look (GRAPH_UI_PROMPT §7 "Overview lens"):
// square boxes with a 1.5 px ink outline, a 3-letter tag band, size by program count in steps,
// risk as a number on the second line (never a glow), edge width by weight, dashed = inferred.
// fcose, expand/collapse and the cached positions are unchanged (GraphLens + model.ts).

import type { StylesheetJson } from "cytoscape";

import { displayName, type Role } from "../../../theme/labels";
import { SX, SX_FONT } from "../../../theme/schematic";
import type { ThemeName } from "../../../theme/tokens";
import { leafSize, type VNode } from "../model";
import { TAG } from "./nodes";

const BAND = 30;
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const labelWidth = (name: string) => name.length * 7.6 + 14;

/** Box height in steps: generous padding so cards breathe on 1080p projectors. */
function height(n: VNode): number {
  switch (n.label) {
    case "Domain": { const c = num(n.props.programCount); return c >= 60 ? 70 : c >= 30 ? 60 : 50; }
    case "Module": { const c = num(n.props.programCount); return c >= 15 ? 52 : 46; }
    case "Program": { const r = num(n.props.riskScore); return r >= 70 ? 48 : r >= 40 ? 42 : 38; }
    default: return 40;
  }
}

const bandCache = new Map<string, string>();
/** Calm muted pill/strip tag drawn at the card's left edge. */
function band(tag: string, h: number, theme: ThemeName): string {
  const key = `${tag}:${h}:${theme}`;
  let uri = bandCache.get(key);
  if (!uri) {
    const t = SX[theme];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BAND}" height="${h}">`
      + `<rect width="${BAND}" height="${h}" fill="${t.surfaceAlt}"/>`
      + `<line x1="${BAND - 0.5}" y1="0" x2="${BAND - 0.5}" y2="${h}" stroke="${t.hairline}" stroke-width="1"/>`
      + `<text x="${BAND / 2}" y="${h / 2 + 3.5}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="10.5" font-weight="600" fill="${t.inkMuted}">${tag}</text></svg>`;
    uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    bandCache.set(key, uri);
  }
  return uri;
}

/** Extra node data for the calm card look; merged over nodeData() by GraphLens. */
export function sxNodeData(n: VNode, role: Role, theme: ThemeName) {
  const name = displayName(n.label, n.name, role);
  const risk = typeof n.props.riskScore === "number" ? n.props.riskScore : typeof n.props.riskMax === "number" ? n.props.riskMax : null;
  const count = num(n.props.programCount);
  const line2 = n.label === "Program" && risk !== null ? `risk ${risk}`
    : (n.label === "Domain" || n.label === "Module") && count ? `${count} ${count === 1 ? "program" : "programs"}${risk ? ` · max risk ${risk}` : ""}` : "";
  const h = height(n);
  return {
    sxCaption: line2 ? `${name}\n${line2}` : name,
    sxW: Math.round(Math.max(leafSize(n), labelWidth(name), line2.length * 6.2 + 16) + BAND + 8),
    sxH: h,
    sxBand: band(TAG[n.label] ?? "?", h, theme),
  };
}

export function sxStyle(theme: ThemeName): StylesheetJson {
  const t = SX[theme];
  return [
    {
      selector: "node",
      style: {
        shape: "round-rectangle",
        "corner-radius": 8,
        width: "data(sxW)",
        height: "data(sxH)",
        "background-color": t.surface,
        "background-image": "data(sxBand)",
        "background-position-x": "0px",
        "background-position-y": "0px",
        "background-width": `${BAND}px`,
        "background-height": "100%",
        "background-fit": "none",
        "background-clip": "node",
        "background-image-containment": "inside",
        "border-color": t.hairline,
        "border-width": 1.2,
        label: "data(sxCaption)",
        color: t.ink,
        "font-family": SX_FONT.sans,
        "font-size": 12,
        "font-weight": 700,
        "text-valign": "center",
        "text-halign": "center",
        "text-margin-x": BAND / 2,
        "text-wrap": "wrap",
        "text-max-width": "210px",
        "line-height": 1.35,
        "min-zoomed-font-size": 5,
        "transition-property": "opacity, border-width, border-color",
        "transition-duration": 140,
      },
    },
    { selector: "node.k-Domain", style: { "font-size": 13.5, "font-weight": 700 } },
    { selector: "node.k-Program, node.k-Field, node.k-Copybook, node.k-Table, node.k-Job", style: { "font-family": SX_FONT.mono, "font-size": 12 } },
    { selector: "node.k-Unknown", style: { "background-color": t.flagTint, "border-color": t.flag, color: t.ink, "border-style": "dashed" } },
    { selector: "node.medium", style: { "border-color": t.warnText, "border-width": 1.3 } },
    { selector: "node.high", style: { "border-color": t.downstream, "border-width": 1.5 } },
    {
      // An opened group: calm translucent surface with sharper header and optional risk border tint.
      selector: "node:parent",
      style: {
        "corner-radius": 10,
        "background-image": "none",
        "background-color": theme === "dark" ? t.ink : t.surfaceAlt,
        "background-opacity": theme === "dark" ? 0.035 : 0.45,
        "border-width": 1.2,
        "border-color": t.hairline,
        "text-valign": "top",
        "text-halign": "center",
        "text-margin-x": 0,
        "text-margin-y": -8,
        color: t.ink,
        "font-size": 12.5,
        "font-weight": 600,
        "text-background-color": t.paper,
        "text-background-opacity": 0.9,
        "text-background-padding": "3px",
        "min-zoomed-font-size": 5,
      },
    },
    { selector: "node:parent.medium", style: { "border-color": t.warnText, "border-width": 1.4 } },
    { selector: "node:parent.high", style: { "border-color": t.downstream, "border-width": 1.6 } },
    { selector: "node.hover", style: { "border-width": 1.8, "border-color": t.inkMuted, "outline-width": 1.5, "outline-color": t.inkMuted, "outline-offset": 2, "outline-style": "solid", "outline-opacity": 0.3, "min-zoomed-font-size": 0, "z-index": 20 } },
    {
      // Selected: crisp brand orange frame.
      selector: "node.sel",
      style: { "border-width": 2.2, "border-color": t.brand, "outline-width": 3, "outline-color": t.brand, "outline-offset": 3, "outline-style": "solid", "outline-opacity": 0.38, "min-zoomed-font-size": 0, "z-index": 30 },
    },
    { selector: "node:parent.sel", style: { "border-width": 2, "border-color": t.brand, "outline-width": 0 } },
    { selector: "node.near", style: { opacity: 1, "min-zoomed-font-size": 0 } },
    { selector: "node.faded", style: { opacity: 0.25 } },
    { selector: "node.sx-dim", style: { opacity: 0.14 } },
    { selector: ".sx-off", style: { display: "none" } },
    {
      selector: "edge",
      style: {
        width: 1.4,
        "curve-style": "straight",
        "line-color": t.inkMuted,
        "target-arrow-color": t.inkMuted,
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.65,
        opacity: 0.58,
        "font-family": SX_FONT.mono,
        "font-size": 10.5,
        color: t.ink,
        "text-background-color": t.surface,
        "text-background-opacity": 0.92,
        "text-background-padding": "2px",
        "transition-property": "opacity, width, line-color, target-arrow-color",
        "transition-duration": 140,
      },
    },
    { selector: "edge[type = 'DEPENDS_ON']", style: { width: "mapData(weight, 1, 40, 1.4, 5)", opacity: 0.36, "arrow-scale": 0.55 } },
    { selector: "edge.inferred", style: { "line-style": "dashed", "line-dash-pattern": [5, 3] } },
    { selector: "edge.unresolved", style: { "line-style": "dotted", "line-dash-pattern": [2, 3], "line-color": t.warnText, "target-arrow-color": t.warnText, opacity: 0.75 } },
    { selector: "edge.near", style: { opacity: 0.92, "line-color": t.ink, "target-arrow-color": t.ink, "z-index": 25 } },
    { selector: "edge.sx-edge-in", style: { opacity: 0.96, width: 2.2, "line-color": t.upstream, "target-arrow-color": t.upstream, "arrow-scale": 0.8, label: "data(caption)", "z-index": 35 } },
    { selector: "edge.sx-edge-out", style: { opacity: 0.96, width: 2.2, "line-color": t.warnText, "target-arrow-color": t.warnText, "arrow-scale": 0.8, label: "data(caption)", "z-index": 35 } },
    { selector: "edge.hover", style: { opacity: 1, width: 2.4, "line-color": t.brand, "target-arrow-color": t.brand, label: "data(caption)", "z-index": 40 } },
    { selector: "edge.faded", style: { opacity: 0.08 } },
    { selector: "edge.sx-dim", style: { opacity: 0.14 } },
    // Evidence-chip highlight: brief brand outline.
    { selector: "node.flash", style: { opacity: 1, "border-width": 2.5, "border-color": t.brand, "outline-width": 2, "outline-color": t.brand, "outline-offset": 4, "min-zoomed-font-size": 0, "z-index": 60 } },
    { selector: "edge.flash", style: { opacity: 1, width: 2.8, "line-color": t.brand, "target-arrow-color": t.brand, "z-index": 60 } },
  ] as StylesheetJson;
}
