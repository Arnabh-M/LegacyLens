import cytoscape, { type Core } from "cytoscape";
import { Maximize, Minus, Plus } from "lucide-react";
import { useEffect, useRef } from "react";

import type { GraphEdge, GraphNode } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useFlash } from "../../store/flash";
import { useSession } from "../../store/session";
import { confidenceClass, edgeData, impactStyle, nodeClasses, nodeData } from "../graph/cyStyle";
import { flashIn } from "../graph/flash";
import type { Insets } from "../graph/GraphLens";
import { fade, type ImpactLayout } from "./layout";

const reducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function fitInto(cy: Core, ids: string[], insets: Insets) {
  let eles = ids.length ? cy.collection() : cy.nodes();
  for (const id of ids) eles = eles.union(cy.getElementById(id));
  if (eles.empty()) return;
  const bb = eles.boundingBox({});
  const pad = 40;
  const w = Math.max(cy.width() - insets.left - insets.right - 2 * pad, 100);
  const h = Math.max(cy.height() - insets.top - insets.bottom - 2 * pad, 100);
  const zoom = Math.min(Math.max(Math.min(w / bb.w, h / bb.h), cy.minZoom()), 1.2);
  const pan = { x: insets.left + pad + (w - bb.w * zoom) / 2 - bb.x1 * zoom, y: insets.top + pad + (h - bb.h * zoom) / 2 - bb.y1 * zoom };
  if (reducedMotion()) cy.viewport({ zoom, pan });
  else cy.animate({ zoom, pan }, { duration: 260, easing: "ease-out-cubic" });
}

const dirClass = (n: GraphNode | undefined) =>
  !n || !n.hop ? "" : n.direction === "upstream" ? "imp-up" : "imp-down";

export interface BandCanvasProps {
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
  layout: ImpactLayout;
  focus: { ids: string[]; n: number };
  startId: string | undefined;
  insets: Insets;
  ariaLabel: string;
  /** The two direction captions along the top; omitted for answers that only go one way. */
  captions?: { left?: string; right?: string };
  onDoubleTap?: (node: GraphNode) => void;
}

/**
 * A second Cytoscape canvas over the exploration map, laid out in bands (layout.ts): the subject
 * in the middle, upstream to the left, downstream to the right, each hop one band further out.
 * Used by the impact map (Phase 4) and the answer map (Phase 5). Nodes are added as they arrive
 * and never move, and closing it gives the exploration map back exactly as it was.
 */
export function BandCanvas({ nodes, edges, layout, focus, startId, insets, ariaLabel, captions, onDoubleTap }: BandCanvasProps) {
  const box = useRef<HTMLDivElement>(null);
  const cyRef = useRef<Core | null>(null);
  const insetsRef = useRef(insets);
  insetsRef.current = insets;
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const dblRef = useRef(onDoubleTap);
  dblRef.current = onDoubleTap;

  const selected = useGraph((s) => s.selected);
  const theme = useSession((s) => s.theme);
  const role = useSession((s) => s.role) ?? "architect";

  useEffect(() => {
    const cy = cytoscape({
      container: box.current, style: impactStyle(useSession.getState().theme),
      minZoom: 0.1, maxZoom: 2.5, boxSelectionEnabled: false, selectionType: "single", autoungrabify: true,
    });
    cyRef.current = cy;
    const { select } = useGraph.getState();
    cy.on("tap", "node", (e) => select(e.target.id()));
    cy.on("tap", (e) => { if (e.target === cy) select(null); });
    cy.on("dbltap", "node", (e) => {
      const n = nodesRef.current[e.target.id()];
      if (n && dblRef.current) dblRef.current(n);
    });
    cy.on("mouseover", "node", (e) => { e.target.addClass("hover"); if (box.current) box.current.style.cursor = "pointer"; });
    cy.on("mouseout", "node", (e) => { e.target.removeClass("hover"); if (box.current) box.current.style.cursor = ""; });
    cy.on("mouseover", "edge", (e) => e.target.addClass("hover"));
    cy.on("mouseout", "edge", (e) => e.target.removeClass("hover"));
    return () => { cy.destroy(); cyRef.current = null; };
  }, []);

  useEffect(() => { cyRef.current?.style(impactStyle(theme)); }, [theme]);

  // Mirror the props: add what is new at its band position; drop what a new run no longer has.
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy) return;
    cy.batch(() => {
      cy.elements().forEach((el) => {
        const id = el.id();
        if (el.isNode() ? !nodes[id] : !edges[id]) cy.remove(el);
      });
      for (const n of Object.values(nodes)) {
        const p = layout.pos[n.id];
        if (!p) continue;
        const data = { ...nodeData({ ...n, parent: null, x: p.x, y: p.y }, role, theme), parent: undefined, fade: fade(n.hop) };
        const classes = [nodeClasses({ ...n, parent: null, x: 0, y: 0 }), dirClass(n), n.id === startId ? "imp-start" : ""].join(" ");
        const el = cy.getElementById(n.id);
        if (el.nonempty()) { el.data(data); el.classes(classes); el.position({ ...p }); }
        else cy.add({ group: "nodes", data, classes, position: { ...p } });
      }
      for (const e of Object.values(edges)) {
        if (cy.getElementById(e.id).nonempty() || !layout.pos[e.source] || !layout.pos[e.target]) continue;
        const [a, b] = [nodes[e.source], nodes[e.target]];
        const far = (a?.hop ?? 0) >= (b?.hop ?? 0) ? a : b;
        cy.add({ group: "edges", data: edgeData(e), classes: `${confidenceClass(e)} ${dirClass(far)}` });
      }
    });
    applySelection(cy, useGraph.getState().selected, startId);
  }, [nodes, edges, layout, role, theme, startId]);

  useEffect(() => { if (cyRef.current) applySelection(cyRef.current, selected, startId); }, [selected, startId]);

  const flash = useFlash((s) => s.flash);
  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || flash.n === 0) return;
    return flashIn(cy, flash.ids);
  }, [flash]);

  useEffect(() => {
    const cy = cyRef.current;
    if (!cy || focus.n === 0) return;
    const t = setTimeout(() => fitInto(cy, focus.ids, insetsRef.current), 30);
    return () => clearTimeout(t);
  }, [focus]);

  return (
    <div className="absolute inset-0 z-[15]">
      <div ref={box} className="ll-backdrop h-full w-full" role="img" aria-label={ariaLabel} />
      {captions && (
        <div className="pointer-events-none absolute flex justify-between text-xs font-semibold" style={{ left: insets.left + 8, right: insets.right + 8, top: insets.top - 36 }}>
          {captions.left ? <span className="rounded-full border border-line bg-surface/90 px-2.5 py-1 text-info">{captions.left}</span> : <span />}
          {captions.right ? <span className="rounded-full border border-line bg-surface/90 px-2.5 py-1 text-accent-text">{captions.right}</span> : <span />}
        </div>
      )}
      <div className="ll-panel absolute z-10 flex flex-col gap-1 p-1" style={{ right: insets.right + 16, bottom: insets.bottom + 16 }}>
        <Tool label="Zoom in" onClick={() => zoomBy(cyRef.current, 1.25)}><Plus className="h-4 w-4" /></Tool>
        <Tool label="Zoom out" onClick={() => zoomBy(cyRef.current, 0.8)}><Minus className="h-4 w-4" /></Tool>
        <Tool label="Fit everything (F)" onClick={() => cyRef.current && fitInto(cyRef.current, [], insets)}><Maximize className="h-4 w-4" /></Tool>
      </div>
    </div>
  );
}

function Tool({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-raised hover:text-ink">{children}</button>
  );
}

function zoomBy(cy: Core | null, f: number) {
  if (!cy) return;
  cy.animate({ zoom: { level: cy.zoom() * f, position: { x: cy.width() / 2, y: cy.height() / 2 } } } as never, { duration: 150 });
}

/** Selected node + its direct links stand out. The start is the subject of the whole map, so
 * selecting it fades nothing. */
function applySelection(cy: Core, id: string | null, startId: string | undefined) {
  cy.batch(() => {
    cy.elements().removeClass("sel near faded");
    if (!id) return;
    const el = cy.getElementById(id);
    if (el.empty()) return;
    el.addClass("sel").select();
    if (id === startId) return;
    const near = el.closedNeighborhood();
    near.addClass("near");
    cy.elements().not(near).addClass("faded");
  });
}
