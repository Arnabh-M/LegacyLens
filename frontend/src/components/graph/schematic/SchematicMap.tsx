import { Maximize, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import type { GraphEdge, GraphNode, UnresolvedCall } from "../../../api/types";
import { useGraph } from "../../../store/graph";
import { useFlash } from "../../../store/flash";
import { useDataFlow } from "../../dataflow/store";
import { useSession } from "../../../store/session";
import { useUiLayout } from "../../../store/uiLayout";
import { LABELS, REL_TEXT, displayName } from "../../../theme/labels";
import { bounds, columnTitle, COL_GAP, dirOf, type Box, type Placement, type Wire } from "./columns";
import { draw } from "./drawing";
import { ArrowDefs, ChipShape, ClusterShape, DiamondShape, NodeShape, WirePath, dirColor } from "./nodes";

export interface SchematicMapProps {
  nodes: Record<string, GraphNode>;
  edges: Record<string, GraphEdge>;
  startId: string;
  unresolved: UnresolvedCall[];
  focus: { ids: string[]; n: number };
  /** Columns the run will fill (ruler ticks show before their data arrives). */
  expectCols: number[];
  drawing: string; // title block: DRAWING
  scope: string; // title block: SCOPE
  source: string; // title block: SOURCE
  ariaLabel: string;
  capMessage?: string | null;
  onDoubleTap?: (n: GraphNode) => void;
}

/** The smallest zoom an automatic fit uses: below it 10–12 px labels stop being readable. */
const READABLE = 0.6;
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * The schematic impact/answer drawing (GRAPH_UI_PROMPT §5–7): SVG, deterministic columns, orthogonal
 * wires. Rows are cached per result (placementRef), so nothing already drawn ever moves. Pan and zoom
 * write the transform straight to the DOM (no React render per wheel tick), and a panel resize needs
 * nothing at all: the SVG simply fills its box.
 */
export function SchematicMap(p: SchematicMapProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const view = useRef({ k: 1, x: 0, y: 0 });
  const touched = useRef(false); // the user panned or zoomed: stop auto-fitting
  const placementRef = useRef<Placement | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<{ w: Wire; x: number; y: number; pinned: boolean } | null>(null);
  const [hoverNode, setHoverNode] = useState<string | null>(null);
  const selected = useGraph((s) => s.selected);
  const role = useSession((s) => s.role) ?? "architect";
  const hiddenTypes = useUiLayout((s) => s.hiddenTypes);
  const hiddenConf = useUiLayout((s) => s.hiddenConfidence);
  const hiddenRisk = useUiLayout((s) => s.hiddenRisk);
  const flash = useFlash((s) => s.flash);

  // A new subject = a new drawing: forget rows, clusters and the pinned label.
  useEffect(() => { placementRef.current = null; setExpanded(new Set()); setHover(null); setHoverNode(null); }, [p.startId]);

  const d = useMemo(() => {
    const out = draw({
      nodes: p.nodes, edges: p.edges, startId: p.startId, unresolved: p.unresolved, expanded,
      hidden: (n) => n.id !== p.startId && (hiddenTypes.includes(n.label)
        || (typeof n.props.riskBand === "string" && hiddenRisk.includes(n.props.riskBand as "low"))),
      hiddenEdge: (e) => hiddenConf.includes(e.confidence),
    }, placementRef.current);
    return out;
  }, [p.nodes, p.edges, p.startId, p.unresolved, expanded, hiddenTypes, hiddenConf, hiddenRisk]);
  placementRef.current = d.placement;

  const byKey = useMemo(() => new Map(d.geo.boxes.map((b) => [b.key, b])), [d]);
  const cols = useMemo(() => [...new Set([...p.expectCols, ...d.geo.cols])].sort((a, b) => a - b), [p.expectCols, d.geo.cols]);
  const minCol = cols[0] ?? 0;
  const top = Math.min(0, ...d.geo.boxes.map((b) => b.y - b.h / 2));
  const flashed = new Set(flash.n ? flash.ids : []);

  const apply = (animate: boolean) => {
    const g = layer.current;
    if (!g) return;
    const { k, x, y } = view.current;
    g.style.transition = animate && !reduced() ? "transform 260ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
    g.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  };

  const fit = (ids: string[], animate = true) => {
    const svg = svgRef.current;
    if (!svg) return;
    const keys = ids.map((id) => d.geo.home[id]).filter((k): k is string => Boolean(k));
    const chosen = keys.length ? keys.map((k) => byKey.get(k)).filter((b): b is Box => Boolean(b)) : d.geo.boxes;
    const bb = bounds(chosen);
    if (!keys.length) bb.y1 = Math.min(bb.y1, top - 70); // keep the ruler in view
    const { width, height } = svg.getBoundingClientRect();
    if (!width || !height) return;
    const pad = 36;
    const k = Math.min(Math.max(Math.min((width - 2 * pad) / (bb.x2 - bb.x1), (height - 2 * pad) / (bb.y2 - bb.y1)), READABLE), keys.length ? 1.4 : 1.1);
    // Too tall to fit readably (a short canvas): keep labels legible and pin the top (the ruler) in
    // view; the rest is one drag away.
    const tall = (bb.y2 - bb.y1) * k > height - 2 * pad;
    view.current = {
      k,
      x: width / 2 - ((bb.x1 + bb.x2) / 2) * k,
      y: tall ? pad / 2 - bb.y1 * k : height / 2 - ((bb.y1 + bb.y2) / 2) * k,
    };
    apply(animate);
  };

  useEffect(() => { touched.current = false; fit(p.focus.ids, p.focus.n > 1); }, [p.focus]); // eslint-disable-line react-hooks/exhaustive-deps

  // Until the user pans or zooms, keep the drawing fitted: when the canvas box changes (a drawer
  // opens, a panel is dragged) and when streamed hops add boxes. One fit per animation frame.
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const refit = useRef(0);
  const autoFit = () => {
    if (touched.current) return;
    cancelAnimationFrame(refit.current);
    refit.current = requestAnimationFrame(() => fitRef.current(p.focus.ids, false));
  };
  useEffect(autoFit, [d.geo.boxes.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => autoFit());
    ro.observe(svg);
    return () => { ro.disconnect(); cancelAnimationFrame(refit.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Wheel zoom around the pointer; drag on empty paper pans.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      touched.current = true;
      const r = svg.getBoundingClientRect();
      const { k, x, y } = view.current;
      const nk = Math.min(Math.max(k * Math.exp(-e.deltaY * 0.0015), 0.2), 3);
      const px = e.clientX - r.left, py = e.clientY - r.top;
      view.current = { k: nk, x: px - ((px - x) / k) * nk, y: py - ((py - y) / k) * nk };
      apply(false);
    };
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => svg.removeEventListener("wheel", onWheel);
  }, []);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const onDown = (e: PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest("[data-sx-key],[data-sx-wire]")) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const g = drag.current;
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    g.moved = true;
    touched.current = true;
    view.current = { ...view.current, x: view.current.x + dx, y: view.current.y + dy };
    g.x = e.clientX; g.y = e.clientY;
    apply(false);
  };
  const onUp = () => {
    const g = drag.current;
    drag.current = null;
    if (g && !g.moved) { useGraph.getState().select(null); setHover(null); }
  };
  const zoom = (f: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const { width, height } = svg.getBoundingClientRect();
    const { k, x, y } = view.current;
    const nk = Math.min(Math.max(k * f, 0.2), 3);
    touched.current = true;
    view.current = { k: nk, x: width / 2 - ((width / 2 - x) / k) * nk, y: height / 2 - ((height / 2 - y) / k) * nk };
    apply(true);
  };

  const activate = (b: Box) => {
    if (b.kind === "cluster" || b.kind === "chip") {
      setExpanded((s) => { const n = new Set(s); if (n.has(b.key)) n.delete(b.key); else n.add(b.key); return n; });
    } else if (b.id) useGraph.getState().select(b.id);
  };

  // Arrow keys walk the drawing: up/down within a column, left/right to the nearest row next door.
  const onKey = (e: KeyboardEvent<SVGGElement>, b: Box) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); activate(b); return; }
    const pick = (cands: Box[]) => cands.sort((x, y) => Math.abs(x.y - b.y) - Math.abs(y.y - b.y))[0];
    let next: Box | undefined;
    const real = d.geo.boxes.filter((x) => x.kind !== "diamond");
    if (e.key === "ArrowDown") next = real.filter((x) => x.col === b.col && x.y > b.y).sort((x, y) => x.y - y.y)[0];
    else if (e.key === "ArrowUp") next = real.filter((x) => x.col === b.col && x.y < b.y).sort((x, y) => y.y - x.y)[0];
    else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      const step = e.key === "ArrowRight" ? 1 : -1;
      const colsWith = [...new Set(real.map((x) => x.col))].sort((x, y) => x - y);
      const c = colsWith[colsWith.indexOf(b.col) + step];
      if (c !== undefined) next = pick(real.filter((x) => x.col === c));
    } else return;
    e.preventDefault();
    e.stopPropagation();
    if (next) svgRef.current?.querySelector<SVGGElement>(`[data-sx-key="${CSS.escape(next.key)}"]`)?.focus();
  };

  const label = (b: Box): string => {
    if (b.kind === "cluster") return `${b.count} more, folded. Press Enter to show them.`;
    if (b.kind === "chip") return `${b.count} ${b.count === 1 ? "program only includes" : "programs only include"} the copybook: recompile and re-test. Press Enter to list them.`;
    const n = b.id ? p.nodes[b.id] : undefined;
    if (!n) return "";
    if (b.kind === "diamond") return `Unresolved call ${b.letter ?? ""}: ${n.name}`;
    const r = typeof n.props.riskScore === "number" ? `, risk ${n.props.riskScore}` : "";
    return `${LABELS[n.label].plain} ${displayName(n.label, n.name, role)}${r}, ${columnTitle(b.col, d.mode, p.nodes[p.startId]).toLowerCase()}`;
  };

  const capped = p.capMessage;
  const wireAt = (w: Wire, e: { clientX: number; clientY: number }, pinned: boolean) => {
    const r = svgRef.current?.getBoundingClientRect();
    setHover({ w, x: e.clientX - (r?.left ?? 0), y: e.clientY - (r?.top ?? 0), pinned });
  };
  const spotId = hoverNode ?? (hover?.w ? null : selected);
  const spotPath = useMemo(() => {
    if (!spotId) return null;
    const wireKeys = new Set<string>();
    const nodeIds = new Set<string>([spotId]);
    // Walk upstream (incoming edges) and downstream (outgoing edges) across visible swimlane wires.
    const upQ = [spotId];
    const upSeen = new Set<string>([spotId]);
    while (upQ.length) {
      const cur = upQ.shift()!;
      for (const w of d.wires) {
        if (w.edges.some((e) => e.target === cur)) {
          wireKeys.add(w.key);
          for (const e of w.edges) {
            nodeIds.add(e.source);
            nodeIds.add(e.target);
            if (!upSeen.has(e.source)) { upSeen.add(e.source); upQ.push(e.source); }
          }
        }
      }
    }
    const downQ = [spotId];
    const downSeen = new Set<string>([spotId]);
    while (downQ.length) {
      const cur = downQ.shift()!;
      for (const w of d.wires) {
        if (w.edges.some((e) => e.source === cur)) {
          wireKeys.add(w.key);
          for (const e of w.edges) {
            nodeIds.add(e.source);
            nodeIds.add(e.target);
            if (!downSeen.has(e.target)) { downSeen.add(e.target); downQ.push(e.target); }
          }
        }
      }
    }
    return { wireKeys, nodeIds };
  }, [spotId, d.wires]);

  return (
    <div className="sx-paper absolute inset-0 overflow-hidden" data-tour="map">
      <svg ref={svgRef} className="h-full w-full touch-none select-none" role="group" aria-label={p.ariaLabel}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <ArrowDefs />
        <g ref={layer} style={{ transformOrigin: "0 0" }}>
          {/* The ruler: one tick per column, a boxed signed hop number, a caps label. */}
          <g aria-hidden>
            <line x1={(cols[0] ?? 0) * COL_GAP - 90} x2={(cols[cols.length - 1] ?? 0) * COL_GAP + 90} y1={top - 42} y2={top - 42} style={{ stroke: "var(--sx-ink)", strokeWidth: 1 }} />
            {cols.map((c) => {
              const x = c * COL_GAP;
              const has = d.geo.cols.includes(c);
              const color = has ? dirColor(dirOf(c)) : "var(--sx-ink-muted)";
              return (
                <g key={c}>
                  <line x1={x} x2={x} y1={top - 48} y2={top - 36} style={{ stroke: "var(--sx-ink)", strokeWidth: 1 }} />
                  <rect x={x - 17} y={top - 66} width={34} height={18}
                    style={{ fill: has ? "var(--sx-surface)" : "var(--sx-paper)", stroke: color, strokeWidth: 1.2, strokeDasharray: has ? undefined : "2 2", transition: "stroke 150ms" }} />
                  <text x={x} y={top - 53} textAnchor="middle" style={{ fill: color, fontFamily: "var(--sx-mono)", fontSize: 11.5, fontWeight: 600 }}>{c > 0 ? `+${c}` : c < 0 ? `−${-c}` : "0"}</text>
                  <text x={x} y={top - 78} textAnchor="middle" style={{ fill: color, fontFamily: "var(--sx-mono)", fontSize: 11.5, fontWeight: 600, letterSpacing: 1.2 }}>{columnTitle(c, d.mode, p.nodes[p.startId])}</text>
                </g>
              );
            })}
          </g>
          <g>
            {d.wires.map((w) => {
              const hot = hover?.w.key === w.key || Boolean(spotPath?.wireKeys.has(w.key));
              const dim = Boolean(hoverNode && spotPath && !spotPath.wireKeys.has(w.key));
              return (
                <g key={w.key} data-sx-wire style={{ cursor: "pointer" }}
                  onPointerEnter={(e) => { if (!hover?.pinned) wireAt(w, e, false); }}
                  onPointerLeave={() => { if (!hover?.pinned) setHover(null); }}
                  onClick={(e) => wireAt(w, e, true)}>
                  <path d={w.d} style={{ fill: "none", stroke: "transparent", strokeWidth: 10 }} />
                  <WirePath w={w} animate={!reduced()} hot={hot} dim={dim} />
                </g>
              );
            })}
          </g>
          {d.geo.boxes.map((b) => {
            const n = b.id ? p.nodes[b.id] : undefined;
            const sel = Boolean(b.id && b.id === selected);
            const delay = Math.max(0, b.col - minCol) * 40;
            const boxDim = flashed.size
              ? Boolean(b.id && !flashed.has(b.id))
              : Boolean(hoverNode && spotPath && (!b.id || !spotPath.nodeIds.has(b.id)));
            const boxOpacity = flashed.size ? (boxDim ? 0.35 : 1) : (boxDim ? 0.22 : 1);
            return (
              <g key={b.key} data-sx-key={b.key} tabIndex={0} role="button" aria-label={label(b)} aria-pressed={b.kind === "node" ? sel : undefined}
                aria-expanded={b.kind === "cluster" || b.kind === "chip" ? expanded.has(b.key) : undefined}
                className="sx-in-fade" style={{ animationDelay: `${delay}ms`, cursor: "pointer", outline: "none", opacity: boxOpacity, transition: "opacity 140ms ease" }}
                onPointerEnter={() => { if (b.kind === "node" && b.id) setHoverNode(b.id); }}
                onPointerLeave={() => { if (b.kind === "node" && b.id) setHoverNode((cur) => (cur === b.id ? null : cur)); }}
                onClick={(e) => { e.stopPropagation(); activate(b); }}
                onDoubleClick={(e) => { e.stopPropagation(); if (n && b.kind === "node") p.onDoubleTap?.(n); }}
                onKeyDown={(e) => onKey(e, b)}>
                {b.kind === "node" && n && <NodeShape b={b} n={n} dir={b.id === p.startId ? "none" : dirOf(b.col)} selected={sel} subject={b.id === p.startId} colName={d.colName[n.id]} />}
                {b.kind === "cluster" && <ClusterShape b={b} dir={dirOf(b.col)} label={clusterLabel(b, p.nodes)} sub={d.mode === "field" && b.col === -1 ? "also use the field" : "click to show"} />}
                {b.kind === "chip" && <ChipShape b={b} open={expanded.has(b.key)} />}
                {b.kind === "diamond" && <DiamondShape b={b} />}
                <rect className="sx-focus" x={b.x - b.w / 2 - 3} y={b.y - b.h / 2 - 3} width={b.w + 6} height={b.h + 6} style={{ fill: "none" }} />
              </g>
            );
          })}
        </g>
      </svg>

      {hover && <WireLabel hover={hover} nodes={p.nodes} onClose={() => setHover(null)} />}
      {capped && <p className="absolute left-1/2 top-3 z-10 -translate-x-1/2 border border-[var(--sx-ink)] bg-[var(--sx-surface)] px-3 py-1.5 text-[12px]" role="status">{capped}</p>}
      {d.skipped > 0 && (
        <button
          type="button"
          onClick={() => useDataFlow.getState().openLineage()}
          className="pointer-events-auto absolute bottom-3 left-3 z-10 inline-flex items-center gap-1.5 rounded-md border border-[var(--sx-hairline)] bg-[var(--sx-surface)] px-2.5 py-1 text-[11.5px] text-[var(--sx-ink-muted)] shadow-sm transition-colors hover:border-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]"
          title={`${d.skipped} longer link${d.skipped === 1 ? "" : "s"} (across more than one column) ${d.skipped === 1 ? "is" : "are"} hidden from this drawing. Click to inspect in Data Flow.`}>
          <span><span className="sx-mono font-semibold text-[var(--sx-ink)]">{d.skipped}</span> longer link{d.skipped === 1 ? "" : "s"} hidden</span>
          <span className="text-[var(--sx-brand-text)]">· Open in Data Flow →</span>
        </button>
      )}
      <div className="absolute right-3 top-3 flex flex-col border border-[var(--sx-ink)] bg-[var(--sx-surface)]">
        <button type="button" className="sx-icon-btn" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.25)}><Plus className="h-4 w-4" /></button>
        <button type="button" className="sx-icon-btn" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(0.8)}><Minus className="h-4 w-4" /></button>
        <button type="button" className="sx-icon-btn" aria-label="Fit everything (F)" title="Fit everything (F)" onClick={() => fit([])}><Maximize className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

function clusterLabel(b: Box, nodes: Record<string, GraphNode>): string {
  const first = b.hidden?.[0] ? nodes[b.hidden[0]] : undefined;
  if (first?.label === "BusinessRule") return `+${b.count} more rules`;
  const plain = first ? LABELS[first.label].plain.toLowerCase() : "items";
  return `+${b.count} ${plain}${(b.count ?? 0) === 1 || plain.endsWith("s") ? "" : "s"}`;
}

function WireLabel({ hover, nodes, onClose }: { hover: { w: Wire; x: number; y: number; pinned: boolean }; nodes: Record<string, GraphNode>; onClose: () => void }) {
  const e = hover.w.edges[0]!;
  const reason = typeof e.props.reason === "string" ? e.props.reason : typeof nodes[e.target]?.props.reason === "string" ? (nodes[e.target]!.props.reason as string) : null;
  const more = hover.w.edges.length - 1;
  return (
    <div role="tooltip" className="sx-in-fade absolute z-10 max-w-[300px] border border-[var(--sx-ink)] bg-[var(--sx-surface)] px-2.5 py-1.5 text-[12px]"
      style={{ left: hover.x + 12, top: hover.y + 12 }}>
      <p><span className="sx-mono font-semibold">{nodes[e.source]?.name ?? e.source}</span> {REL_TEXT[e.type]?.out ?? e.type.toLowerCase()} <span className="sx-mono font-semibold">{nodes[e.target]?.name ?? e.target}</span></p>
      <p className="sx-mono text-[11px] text-[var(--sx-ink-muted)]">{e.confidence} · {e.evidence || "no source line"}{more > 0 ? ` · +${more} more` : ""}</p>
      {reason && <p className="mt-0.5 text-[11px]">{reason}</p>}
      {hover.pinned && <button type="button" className="sx-link mt-1" onClick={onClose}>Close</button>}
    </div>
  );
}
