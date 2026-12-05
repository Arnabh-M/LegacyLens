import type { StylesheetJson } from "cytoscape";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { GraphEdge, NodeLabel } from "../../api/types";
import { LABELS, REL_TEXT, displayName, type Role } from "../../theme/labels";
import { THEMES, type ThemeName } from "../../theme/tokens";
import { PAD, leafSize, type VNode } from "./model";

/** Blend two #rrggbb colours (t = share of `a`), returned as rgb() for Cytoscape. */
export function mix(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `rgb(${x.map((v, i) => Math.round(v * t + y[i]! * (1 - t))).join(",")})`;
}

const iconCache = new Map<string, string>();

/** The label's lucide icon as an SVG data URI, drawn inside the node like Bloom does. */
export function iconUri(label: NodeLabel, theme: ThemeName): string {
  const key = `${label}:${theme}`;
  let uri = iconCache.get(key);
  if (!uri) {
    const svg = renderToStaticMarkup(createElement(LABELS[label].icon, {
      color: LABELS[label].color[theme], size: 48, strokeWidth: 2,
    }));
    uri = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    iconCache.set(key, uri);
  }
  return uri;
}

export function nodeData(n: VNode, role: Role, theme: ThemeName) {
  const m = LABELS[n.label];
  const t = THEMES[theme];
  const risk = typeof n.props.riskScore === "number" ? n.props.riskScore : null;
  return {
    id: n.id,
    parent: n.parent ?? undefined,
    caption: displayName(n.label, n.name, role),
    kind: n.label,
    size: leafSize(n),
    color: m.color[theme],
    fill: mix(m.color[theme], t.canvas, theme === "dark" ? 0.16 : 0.12),
    icon: iconUri(n.label, theme),
    risk,
  };
}

export function nodeClasses(n: VNode): string {
  const c = [LABELS[n.label].mono ? "mono" : "", `k-${n.label}`];
  // Programs carry their own band; areas and groups glow for the riskiest program inside them.
  const riskMax = typeof n.props.riskMax === "number" ? n.props.riskMax : 0;
  if (n.props.riskBand === "high" || riskMax >= 70) c.push("high");
  else if (n.props.riskBand === "medium") c.push("medium");
  return c.filter(Boolean).join(" ");
}

export function edgeData(e: GraphEdge) {
  return {
    id: e.id, source: e.source, target: e.target, type: e.type,
    caption: REL_TEXT[e.type]?.out ?? e.type.toLowerCase(),
    weight: typeof e.props.weight === "number" ? e.props.weight : 1,
  };
}

export function buildStyle(theme: ThemeName): StylesheetJson {
  const t = THEMES[theme];
  const label = {
    color: t.text,
    "font-family": "Inter, system-ui, sans-serif",
    "font-size": 12,
    "font-weight": 600,
    "text-outline-color": t.canvas,
    "text-outline-width": 3,
    "text-outline-opacity": 1,
    "min-zoomed-font-size": 9, // level of detail: captions hide when zoomed far out
  };
  return [
    {
      selector: "node",
      style: {
        ...label,
        label: "data(caption)",
        width: "data(size)",
        height: "data(size)",
        "background-color": "data(fill)",
        "background-image": "data(icon)",
        "background-width": "48%",
        "background-height": "48%",
        "background-clip": "none",
        "border-color": "data(color)",
        "border-width": 2,
        "text-valign": "bottom",
        "text-margin-y": 6,
        "text-wrap": "ellipsis",
        "text-max-width": "160px",
        "transition-property": "opacity, border-width, underlay-opacity",
        "transition-duration": 150,
      },
    },
    ...(Object.entries(LABELS) as [NodeLabel, (typeof LABELS)[NodeLabel]][]).map(([k, m]) => ({
      selector: `node.k-${k}`,
      style: { shape: m.shape },
    })),
    { selector: "node.mono", style: { "font-family": "JetBrains Mono, ui-monospace, monospace", "font-size": 11.5 } },
    { selector: "node.k-Domain", style: { "font-size": 16, "font-weight": 700, "text-margin-y": 8 } },
    { selector: "node.k-Module", style: { "font-size": 13 } },
    { selector: "node.k-Unknown", style: { "border-style": "dashed", "border-width": 2.5 } },
    {
      selector: "node.medium",
      style: { "underlay-color": t.warn, "underlay-opacity": theme === "dark" ? 0.16 : 0.22, "underlay-padding": 6, "underlay-shape": "ellipse" },
    },
    {
      selector: "node.high",
      style: {
        "border-width": 3.5, "underlay-color": t.danger, "underlay-opacity": theme === "dark" ? 0.3 : 0.25,
        "underlay-padding": 12, "underlay-shape": "ellipse",
      },
    },
    {
      // An opened group: a soft tinted box with its caption on top.
      selector: "node:parent",
      style: {
        shape: "round-rectangle",
        "background-image": "none",
        "background-color": "data(color)",
        "background-opacity": theme === "dark" ? 0.06 : 0.07,
        "border-width": 1.5,
        "border-opacity": 0.65,
        padding: `${PAD}px`,
        "text-valign": "top",
        "text-halign": "center",
        "text-margin-y": -6,
        color: "data(color)",
        "font-size": 13,
        "font-weight": 700,
        "min-zoomed-font-size": 6,
        "corner-radius": 22,
        "underlay-opacity": 0,
      },
    },
    { selector: "node.hover", style: { "border-width": 3.5, "min-zoomed-font-size": 0, "z-index": 20 } },
    {
      selector: "node.sel",
      style: {
        "border-color": t.accent, "border-width": 4, "underlay-color": t.accent,
        "underlay-opacity": 0.32, "underlay-padding": 10, "min-zoomed-font-size": 0, "z-index": 30,
      },
    },
    // An open group shows selection as a bold outline, not a glow behind its whole box.
    { selector: "node:parent.sel", style: { "underlay-opacity": 0, "border-width": 3, "border-opacity": 1 } },
    { selector: "node:parent.high", style: { "underlay-opacity": 0 } },
    { selector: "node.near", style: { "min-zoomed-font-size": 0 } },
    { selector: "node.faded", style: { opacity: 0.22 } },
    {
      selector: "edge",
      style: {
        width: 1.4,
        "curve-style": "bezier",
        "line-color": t.edge,
        "target-arrow-color": t.edge,
        "target-arrow-shape": "triangle",
        "arrow-scale": 0.8,
        opacity: 0.7,
        "font-family": "Inter, system-ui, sans-serif",
        "font-size": 10,
        color: t.text,
        "text-background-color": t.surface,
        "text-background-opacity": 0.92,
        "text-background-padding": "2px",
        "text-background-shape": "roundrectangle",
        "text-rotation": "autorotate",
      },
    },
    {
      selector: "edge[type = 'DEPENDS_ON']",
      // Business-area links are summaries: quiet until something is selected, width = weight.
      style: { width: "mapData(weight, 1, 40, 1, 6)", "line-color": t.info, "target-arrow-color": t.info, opacity: 0.22, "arrow-scale": 0.6 },
    },
    { selector: "edge[type = 'READS'], edge[type = 'WRITES']", style: { "line-color": mix(t.info, t.edge, 0.6), "target-arrow-color": mix(t.info, t.edge, 0.6) } },
    { selector: "edge.inferred", style: { "line-style": "dashed", "line-dash-pattern": [6, 5] } },
    {
      selector: "edge.unresolved",
      style: { "line-style": "dotted", "line-color": t.danger, "target-arrow-color": t.danger, width: 2, opacity: 0.9 },
    },
    { selector: "edge.near", style: { opacity: 0.95, "z-index": 25 } },
    { selector: "edge.hover", style: { opacity: 1, width: 3, label: "data(caption)", "z-index": 40 } },
    { selector: "edge.faded", style: { opacity: 0.07 } },
    // Evidence-chip highlight (Phase 6): a short glow that wins over fading and impact colours.
    {
      selector: "node.flash",
      style: {
        opacity: 1, "border-color": t.accent, "border-width": 5, "underlay-color": t.accent,
        "underlay-opacity": 0.45, "underlay-padding": 16, "underlay-shape": "ellipse",
        "min-zoomed-font-size": 0, "z-index": 60,
      },
    },
    { selector: "edge.flash", style: { opacity: 1, width: 4, "line-color": t.accent, "target-arrow-color": t.accent, "z-index": 60 } },
  ] as StylesheetJson;
}

export const confidenceClass = (e: GraphEdge) => (e.confidence === "certain" ? "" : e.confidence);

/**
 * The impact map (Phase 4): the normal style plus direction colours (upstream = blue `info`,
 * downstream = orange `accent`), opacity fading with hop distance (`data(fade)`), and an
 * outlined start. Confidence line styles and selection fading are re-applied last so they win.
 */
export function impactStyle(theme: ThemeName): StylesheetJson {
  const t = THEMES[theme];
  const base = buildStyle(theme) as unknown as { selector: string; style: Record<string, unknown> }[];
  const keepLast = new Set(["edge.inferred", "edge.unresolved", "node.faded", "edge.faded", "node.sel", "edge.hover", "node.hover", "node.flash", "edge.flash"]);
  const late = base.filter((r) => keepLast.has(r.selector));
  return [
    ...base.filter((r) => !keepLast.has(r.selector)),
    { selector: "node[fade]", style: { opacity: "data(fade)" } },
    { selector: "node.imp-down", style: { "border-color": t.accent, "border-width": 3 } },
    { selector: "node.imp-up", style: { "border-color": t.info, "border-width": 3 } },
    {
      selector: "node.imp-start",
      style: {
        "border-color": t.text, "border-width": 5, "border-style": "double", "underlay-color": t.accent,
        "underlay-opacity": 0.28, "underlay-padding": 14, "underlay-shape": "ellipse", "min-zoomed-font-size": 0,
        "font-size": 14, "z-index": 25,
      },
    },
    { selector: "edge.imp-down", style: { "line-color": mix(t.accent, t.edge, 0.75), "target-arrow-color": mix(t.accent, t.edge, 0.75), opacity: 0.6 } },
    { selector: "edge.imp-up", style: { "line-color": mix(t.info, t.edge, 0.75), "target-arrow-color": mix(t.info, t.edge, 0.75), opacity: 0.6 } },
    ...late,
  ] as StylesheetJson;
}
