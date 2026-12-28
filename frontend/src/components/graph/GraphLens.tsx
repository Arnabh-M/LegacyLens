import cytoscape, { type Core, type ElementDefinition } from "cytoscape";
import fcose from "cytoscape-fcose";
import { LayoutGrid, Loader2, Maximize, Minus, Plus, RotateCcw } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { useGraph, visibleEdges } from "../../store/graph";
import { useFlash } from "../../store/flash";
import { useSession } from "../../store/session";
import { useUi } from "../../store/ui";
import { useUiLayout } from "../../store/uiLayout";
import type { ThemeName } from "../../theme/tokens";
import { Button } from "../ui/Button";
import { buildStyle, confidenceClass, edgeData, nodeClasses, nodeData } from "./cyStyle";
import { flashIn } from "./flash";
import { ancestors, type VNode } from "./model";
import { sxNodeData, sxStyle } from "./schematic/sxCyStyle";
import type { GraphActions } from "./useGraphActions";

cytoscape.use(fcose);

export interface Insets { left: number; right: number; top: number; bottom: number }

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Fit `ids` (or everything) into the part of the canvas the floating panels don't cover. */
function fitInto(cy: Core, ids: string[], insets: Insets) {
  let eles = cy.nodes();
  if (ids.length) {
    eles = cy.collection();
    for (const id of ids) eles = eles.union(cy.getElementById(id));
  }
  eles = eles.union(eles.descendants());
  if (eles.empty()) return;
  const bb = eles.boundingBox({});
  const pad = 48;
  const w = Math.max(cy.width() - insets.left - insets.right - 2 * pad, 100);
  const h = Math.max(cy.height() - insets.top - insets.bottom - 2 * pad, 100);
  const zoom = Math.min(Math.max(Math.min(w / bb.w, h / bb.h), cy.minZoom()), 1.3);
  const pan = {
    x: insets.left + pad + (w - bb.w * zoom) / 2 - bb.x1 * zoom,
    y: insets.top + pad + (h - bb.h * zoom) / 2 - bb.y1 * zoom,
  };
  if (reducedMotion()) cy.viewport({ zoom, pan });
  else cy.animate({ zoom, pan }, { duration: 320, easing: "ease-out-cubic" });
}

/** `sx` (optional): draw in the schematic look with that theme (VITE_UI_SCHEMATIC). Omitted = classic. */
export function GraphLens({ actions, insets, sx }: { actions: GraphActions; insets: Insets; sx?: ThemeName }) {
  const box = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const insetsRef = useRef(insets);
  insetsRef.current = insets;

  const view = useGraph((s) => s.view);
  const edgeMap = useGraph((s) => s.edges);
  const overviewEdges = useGraph((s) => s.overviewEdges);
  const selected = useGraph((s) => s.selected);
  const focus = useGraph((s) => s.focus);
  const theme = useSession((s) => s.theme);
  const role = useSession((s) => s.role) ?? "architect";
  const busy = useUi((s) => s.busy);
  const hiddenTypes = useUiLayout((s) => s.hiddenTypes);
  const hiddenRisk = useUiLayout((s) => s.hiddenRisk);
  const sxRef = useRef(sx);
  sxRef.current = sx;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const hoveredRef = useRef<string | null>(null);
  const [spotlighted, setSpotlighted] = useState(false);
  const edges = useMemo(
    () => visibleEdges({ view, edges: edgeMap, overviewEdges }), [view, edgeMap, overviewEdges]);
  // Schematic only: the left rail's Show / Risk filters hide items (never re-lays out).
  const classesFor = (n: VNode) => {
    const base = nodeClasses(n);
    const riskMax = typeof n.props.riskMax === "number" ? n.props.riskMax : 0;
    const med = riskMax >= 40 && riskMax < 70 && !base.includes("high") && !base.includes("medium") ? " medium" : "";
    const off = sx && (hiddenTypes.includes(n.label)
      || (typeof n.props.riskBand === "string" && hiddenRisk.includes(n.props.riskBand as "low")));
    return `${base}${med}${off ? " sx-off" : ""}`.trim();
  };

  // Create once.
  useEffect(() => {
    const cy = cytoscape({
      container: box.current,
      style: sxRef.current ? sxStyle(sxRef.current) : buildStyle(useSession.getState().theme),
      minZoom: 0.12,
      maxZoom: 2.5,
      boxSelectionEnabled: false,
      selectionType: "single",
    });
    cyRef.current = cy;
    const { select } = useGraph.getState();
    cy.on("tap", "node", (e) => select(e.target.id()));
    cy.on("dbltap", "node", (e) => void actions.toggle(e.target.id()));
    cy.on("tap", (e) => { if (e.target === cy) select(null); });
    cy.on("mouseover", "node", (e) => {
      const nid = e.target.id();
      hoveredRef.current = nid;
      e.target.addClass("hover");
      if (box.current) box.current.style.cursor = "pointer";
      applySpotlight(cy, selectedRef.current, nid);
      setSpotlighted(true);
    });
    cy.on("mouseout", "node", (e) => {
      e.target.removeClass("hover");
      if (hoveredRef.current === e.target.id()) hoveredRef.current = null;
      if (box.current) box.current.style.cursor = "";
      applySpotlight(cy, selectedRef.current, hoveredRef.current);
      setSpotlighted(Boolean(hoveredRef.current || selectedRef.current));
    });
    cy.on("mouseover", "edge", (e) => e.target.addClass("hover"));
    cy.on("mouseout", "edge", (e) => e.target.removeClass("hover"));
    cy.on("dragfree", "node", () => syncBack(cy));
    return () => { cy.destroy(); cyRef.current = null; };
  }, [actions]);

  useEffect(() => { cyRef.current?.style(sx ? sxStyle(sx) : buildStyle(theme)); }, [theme, sx]);

  // Mirror the store into Cytoscape: add, remove, re-parent, move (never re-layout).
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    const animate = !reducedMotion();
    cy.batch(() => {
      cy.nodes().forEach((n) => { if (n.inside() && !view.nodes[n.id()]) cy.remove(n); });
      const keep = new Set(edges.map((e) => e.id));
      cy.edges().forEach((e) => { if (!keep.has(e.id())) cy.remove(e); });

      const depth = (id: string) => ancestors(view, id).length;
      const ordered = Object.values(view.nodes).sort((a, b) => depth(a.id) - depth(b.id));
      for (const n of ordered) {
        const data = { ...nodeData(n, role, theme), ...(sx ? sxNodeData(n, role, sx) : {}) };
        const el = cy.getElementById(n.id);
        if (el.nonempty()) {
          const { parent, ...rest } = data;
          if ((el.parent().first().id() || undefined) !== parent) el.move({ parent: parent ?? null });
          el.data(rest);
          el.classes(classesFor(n));
        } else {
          cy.add({ group: "nodes", data, classes: classesFor(n), position: { x: n.x, y: n.y } });
        }
      }
      for (const n of ordered) {
        const el = cy.getElementById(n.id);
        if (!el.isChildless()) continue;
        const p = el.position();
        if (Math.abs(p.x - n.x) > 0.5 || Math.abs(p.y - n.y) > 0.5) {
          if (animate) el.animate({ position: { x: n.x, y: n.y } }, { duration: 220 });
          else el.position({ x: n.x, y: n.y });
        }
      }
      const add: ElementDefinition[] = [];
      for (const e of edges) {
        if (cy.getElementById(e.id).nonempty()) continue;
        // A line from a group to something drawn inside it says nothing: skip it.
        if (ancestors(view, e.target).includes(e.source) || ancestors(view, e.source).includes(e.target)) continue;
        add.push({ group: "edges", data: edgeData(e), classes: confidenceClass(e) });
      }
      cy.add(add);
    });
    const selId = useGraph.getState().selected;
    if (hoveredRef.current && cy.getElementById(hoveredRef.current).empty()) hoveredRef.current = null;
    applySpotlight(cy, selId, hoveredRef.current);
    setSpotlighted(Boolean(hoveredRef.current || selId));
  }, [view, edges, role, theme, sx, hiddenTypes, hiddenRisk]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!cyRef.current) return;
    applySpotlight(cyRef.current, selected, hoveredRef.current);
    setSpotlighted(Boolean(hoveredRef.current || selected));
  }, [selected]);

  const flash = useFlash((s) => s.flash);
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || flash.n === 0) return;
    return flashIn(cy, flash.ids);
  }, [flash]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || focus.n === 0) return;
    // Wait a frame so freshly added nodes have their size.
    const t = setTimeout(() => fitInto(cy, focus.ids, insetsRef.current), 30);
    return () => clearTimeout(t);
  }, [focus, insets.bottom]);

  const empty = Object.keys(view.nodes).length === 0;

  return (
    <div className="absolute inset-0" data-tour="map">
      {/* Cytoscape forces position:relative on its container, so it fills a positioned wrapper. */}
      <div ref={box} className="ll-backdrop h-full w-full" role="img"
        aria-label="Dependency map. Use the search box, or the Connections list in the side panel, to navigate with the keyboard." />
      {busy && (
        <div className="ll-panel absolute left-1/2 top-4 z-10 flex -translate-x-1/2 items-center gap-2 px-3 py-1.5 text-sm" role="status">
          <Loader2 className="h-4 w-4 animate-spin text-accent-text" aria-hidden /> {busy}
        </div>
      )}
      {empty && !busy && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="ll-panel max-w-sm p-6 text-center">
            <p className="font-semibold">The map is empty</p>
            <p className="mt-1 text-muted">Load the business areas to start exploring.</p>
            <Button tone="primary" className="mt-4" onClick={() => void actions.loadOverview()}>Load business areas</Button>
          </div>
        </div>
      )}
      {spotlighted && (
        <div
          aria-hidden
          className="pointer-events-none absolute bottom-4 left-4 z-10 flex items-center gap-3 rounded-full border border-line bg-surface/95 px-3 py-1.5 text-[11.5px] text-muted shadow-md backdrop-blur-sm"
        >
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--sx-upstream,var(--ll-info))]" />
            <span className="text-ink">Blue:</span> Upstream
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[var(--sx-warn-text,var(--ll-warn))]" />
            <span className="text-ink">Amber:</span> Downstream
          </span>
          <span className="hidden border-l border-line pl-2.5 sm:inline">Double-click to open/close</span>
        </div>
      )}
      <div className="ll-panel absolute bottom-4 z-10 flex flex-col gap-1 p-1" style={{ right: insets.right + 16 }}>
        <ToolButton label="Zoom in" onClick={() => zoomBy(cyRef.current, 1.25)}><Plus className="h-4 w-4" /></ToolButton>
        <ToolButton label="Zoom out" onClick={() => zoomBy(cyRef.current, 0.8)}><Minus className="h-4 w-4" /></ToolButton>
        <ToolButton label="Fit everything (F)" onClick={() => cyRef.current && fitInto(cyRef.current, [], insets)}><Maximize className="h-4 w-4" /></ToolButton>
        <ToolButton label="Tidy the layout (moves nodes)" onClick={() => tidy(cyRef.current)}><LayoutGrid className="h-4 w-4" /></ToolButton>
        <ToolButton label="Start over from the business areas" onClick={() => void actions.resetMap()}><RotateCcw className="h-4 w-4" /></ToolButton>
      </div>
    </div>
  );
}

function ToolButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink">
      {children}
    </button>
  );
}

function zoomBy(cy: Core | null, f: number) {
  if (!cy) return;
  cy.animate({ zoom: { level: cy.zoom() * f, position: { x: cy.width() / 2, y: cy.height() / 2 } } } as never, { duration: 150 });
}

/** Selected / hovered node + its 1-hop incoming (blue) & outgoing (amber) neighborhood stand out; the rest dims. */
function applySpotlight(cy: Core, selectedId: string | null, hoveredId: string | null) {
  cy.batch(() => {
    cy.elements().removeClass("sel near faded sx-dim sx-edge-in sx-edge-out");
    if (selectedId) {
      const selEl = cy.getElementById(selectedId);
      if (selEl.nonempty()) selEl.addClass("sel").select();
    }
    const spotId = hoveredId ?? selectedId;
    if (!spotId) return;
    const el = cy.getElementById(spotId);
    if (el.empty()) return;
    const inside = el.descendants();
    const scope = el.union(inside);
    const allEdges = cy.edges();
    const inEdges = allEdges.filter((e) => scope.has(e.target()) && !scope.has(e.source()));
    const outEdges = allEdges.filter((e) => scope.has(e.source()) && !scope.has(e.target()));
    const internalEdges = scope.connectedEdges().filter((e) => scope.has(e.source()) && scope.has(e.target()));
    inEdges.addClass("sx-edge-in near");
    outEdges.addClass("sx-edge-out near");
    internalEdges.addClass("near");

    const neighbors = inEdges.sources().union(outEdges.targets());
    const near = scope
      .union(neighbors)
      .union(neighbors.ancestors())
      .union(el.ancestors())
      .union(inEdges)
      .union(outEdges)
      .union(internalEdges);
    near.addClass("near");
    cy.elements().not(near).filter((x) => x.isEdge() || x.isChildless()).addClass("faded sx-dim");
  });
}

/** Write Cytoscape positions back into the store (after a drag or a tidy). */
function syncBack(cy: Core) {
  const g = useGraph.getState();
  const nodes = { ...g.view.nodes };
  const top = { ...g.layout.top };
  cy.nodes().forEach((n) => {
    const cur = nodes[n.id()];
    if (!n.isChildless() || !cur) return;
    const p = n.position();
    nodes[n.id()] = { ...cur, x: p.x, y: p.y };
    if (!cur.parent) top[n.id()] = { x: p.x, y: p.y };
  });
  // Open groups keep an anchor (where they close back to). If the whole group was dragged,
  // move the anchor with it; if its contents were rearranged (tidy), re-centre it.
  cy.nodes().forEach((n) => {
    const cur = nodes[n.id()];
    if (n.isChildless() || !cur) return;
    const leaves = n.descendants().nodes().toArray().filter((d) => d.isChildless());
    const deltas = leaves.map((d) => {
      const before = g.view.nodes[d.id()];
      return before ? { dx: d.position().x - before.x, dy: d.position().y - before.y } : null;
    }).filter((d): d is { dx: number; dy: number } => d !== null);
    const first = deltas[0];
    if (!first) return;
    const uniform = deltas.every((d) => Math.abs(d.dx - first.dx) < 0.5 && Math.abs(d.dy - first.dy) < 0.5);
    const c = uniform ? { x: cur.x + first.dx, y: cur.y + first.dy } : n.position();
    nodes[n.id()] = { ...cur, x: c.x, y: c.y };
    if (!cur.parent) top[n.id()] = { x: c.x, y: c.y };
  });
  g.setView({ ...g.view, nodes });
  g.remember({ top });
}

/** Explicit, user-asked re-layout (fcose). The only time existing nodes move on their own. */
function tidy(cy: Core | null) {
  if (!cy || cy.nodes().empty()) return;
  const layout = cy.layout({
    name: "fcose", quality: "default", randomize: false, animate: !reducedMotion(), animationDuration: 450,
    nodeDimensionsIncludeLabels: true, idealEdgeLength: 110, nodeRepulsion: 9000, fit: false,
  } as cytoscape.LayoutOptions);
  layout.one("layoutstop", () => syncBack(cy));
  layout.run();
}
