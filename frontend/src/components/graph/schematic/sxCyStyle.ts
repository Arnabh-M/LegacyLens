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

const BAND = 26;
const num = (v: unknown) => (typeof v === "number" ? v : 0);
const labelWidth = (name: string) => name.length * 7.4 + 10; // = model.ts, so boxes fit their grid cell

/** Box height in steps (not a continuous size): bigger areas and riskier programs step up. */
function height(n: VNode): number {
  switch (n.label) {
    case "Domain": { const c = num(n.props.programCount); return c >= 60 ? 64 : c >= 30 ? 54 : 44; }
    case "Module": { const c = num(n.props.programCount); return c >= 15 ? 44 : 38; }
    case "Program": { const r = num(n.props.riskScore); return r >= 70 ? 42 : r >= 40 ? 36 : 32; }
    default: return 30;
  }
}

const bandCache = new Map<string, string>();
/** The tag band as an SVG image (Cytoscape draws it at the box's left edge). */
function band(tag: string, h: number, theme: ThemeName): string {
  const key = `${tag}:${h}:${theme}`;
  let uri = bandCache.get(key);
  if (!uri) {
    const t = SX[theme];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${BAND}" height="${h}"><rect width="${BAND}" height="${h}" fill="${t.ink}"/>`
      + `<text x="${BAND / 2}" y="${h / 2 + 3}" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-size="8" font-weight="600" fill="${t.onFill}">${tag}</text></svg>`;
    uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    bandCache.set(key, uri);
  }
  return uri;
}

/** Extra node data for the schematic look; merged over nodeData() by GraphLens. */
export function sxNodeData(n: VNode, role: Role, theme: ThemeName) {
  const name = displayName(n.label, n.name, role);
  const risk = typeof n.props.riskScore === "number" ? n.props.riskScore : typeof n.props.riskMax === "number" ? n.props.riskMax : null;
  const count = num(n.props.programCount);
  const line2 = n.label === "Program" && risk !== null ? `risk ${risk}`
    : (n.label === "Domain" || n.label === "Module") && count ? `${count} programs${risk ? ` · max risk ${risk}` : ""}` : "";
  const h = height(n);
  return {
    sxCaption: line2 ? `${name}\n${line2}` : name,
    sxW: Math.round(Math.max(leafSize(n), labelWidth(name), line2.length * 6 + 10) + BAND + 2),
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
        shape: "rectangle",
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
        "border-color": t.ink,
        "border-width": 1.5,
        label: "data(sxCaption)",
        color: t.ink,
        "font-family": SX_FONT.mono,
        "font-size": 11,
        "font-weight": 600,
        "text-valign": "center",
        "text-halign": "center",
        "text-margin-x": BAND / 2,
        "text-wrap": "wrap",
        "text-max-width": "200px",
        "line-height": 1.25,
        "min-zoomed-font-size": 5,
        "transition-property": "opacity, border-width",
        "transition-duration": 120,
      },
    },
    { selector: "node.k-Domain", style: { "font-size": 13 } },
    { selector: "node.k-Unknown", style: { "background-color": t.flag, color: t.flagInk, "border-style": "dashed" } },
    {
      // An opened group: a plain ruled box, caption on top. No tint, no glow.
      selector: "node:parent",
      style: {
        "background-image": "none",
        "background-color": t.surface,
        "background-opacity": 0.35,
        "border-width": 1,
        "border-color": t.inkMuted,
        "text-valign": "top",
        "text-halign": "center",
        "text-margin-x": 0,
        "text-margin-y": -6,
        color: t.inkMuted,
        "font-size": 11,
        "min-zoomed-font-size": 5,
      },
    },
    { selector: "node.hover", style: { "border-width": 2.4, "min-zoomed-font-size": 0, "z-index": 20 } },
    {
      // Selected: a heavier outline plus an offset frame (the canvas cannot draw crop marks).
      selector: "node.sel",
      style: { "border-width": 2.4, "outline-width": 1.2, "outline-color": t.ink, "outline-offset": 5, "outline-style": "solid", "outline-opacity": 1, "min-zoomed-font-size": 0, "z-index": 30 },
    },
    { selector: "node:parent.sel", style: { "border-width": 2, "border-color": t.ink, "outline-width": 0 } },
    { selector: "node.near", style: { "min-zoomed-font-size": 0 } },
    { selector: "node.faded", style: { opacity: 0.25 } },
    { selector: ".sx-off", style: { display: "none" } },
    {
      selector: "edge",
      style: {
        width: 1.3,
        // Straight, quiet lines on the overview: the force layout puts areas all around, and elbowed
        // lines there turn into a grid. The impact drawing (columns) is where wires are orthogonal.
        "curve-style": "straight",
        "line-color": t.inkMuted,
        "target-arrow-color": t.inkMuted,
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.7,
        opacity: 0.85,
        "font-family": SX_FONT.mono,
        "font-size": 10,
        color: t.ink,
        "text-background-color": t.surface,
        "text-background-opacity": 1,
        "text-background-padding": "2px",
      },
    },
    { selector: "edge[type = 'DEPENDS_ON']", style: { width: "mapData(weight, 1, 40, 1, 5)", opacity: 0.55, "arrow-scale": 0.6 } },
    { selector: "edge.inferred", style: { "line-style": "dashed", "line-dash-pattern": [5, 3] } },
    { selector: "edge.unresolved", style: { "line-style": "dotted", "line-dash-pattern": [1.5, 3], "line-color": t.ink, "target-arrow-color": t.ink } },
    { selector: "edge.near", style: { opacity: 1, "line-color": t.ink, "target-arrow-color": t.ink, "z-index": 25 } },
    { selector: "edge.hover", style: { opacity: 1, width: 2.4, label: "data(caption)", "z-index": 40 } },
    { selector: "edge.faded", style: { opacity: 0.08 } },
    // Evidence-chip highlight: a heavy ink outline, briefly. No glow.
    { selector: "node.flash", style: { opacity: 1, "border-width": 3, "border-color": t.ink, "outline-width": 2, "outline-color": t.ink, "outline-offset": 4, "min-zoomed-font-size": 0, "z-index": 60 } },
    { selector: "edge.flash", style: { opacity: 1, width: 3, "line-color": t.ink, "target-arrow-color": t.ink, "z-index": 60 } },
  ] as StylesheetJson;
}
