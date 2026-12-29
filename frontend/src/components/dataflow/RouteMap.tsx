import { Maximize, Minus, Plus } from "lucide-react";
import { useEffect, useMemo, useRef, type PointerEvent } from "react";

import { ArrowDefs, dirColor } from "../graph/schematic/nodes";
import { BOX_H, BOX_W, COL_GAP, type DfBox, type DfLayout, type DfWire } from "./layout";
import { DASH, edgeFindings, lineLabel, programsOf, statusInfo } from "./model";
import type { DfPick } from "./store";
import type { DfTrace, DfVariable } from "./types";

const MONO = "var(--sx-mono)";
const SANS = "var(--sx-sans)";
const READABLE = 0.6;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const COL_TITLE = (c: number) => (c === 0 ? "VARIABLE" : c < 0 ? "COMES FROM" : "GOES TO");

/**
 * The route of one trace as a schematic drawing (same visual language as the impact drawing):
 * deterministic columns, a ruler of signed hops, boxes with a tag band, wires labelled with the
 * operation and source line. Wheel zooms, drag pans, the corner buttons zoom and fit.
 */
export function RouteMap({ trace, layout, pick, lit, onPick, onPivot }: {
  trace: DfTrace;
  layout: DfLayout;
  pick: DfPick;
  /** Edge ids of the highlighted backend path, or null (nothing dimmed). */
  lit: Set<string> | null;
  onPick: (p: DfPick) => void;
  /** Clicking a non-root variable box re-centers the trace on that variable. */
  onPivot?: (id: string) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const layer = useRef<SVGGElement>(null);
  const view = useRef({ k: 1, x: 0, y: 0 });
  const nodes = useMemo(() => new Map(trace.nodes.map((n) => [n.id, n])), [trace.nodes]);
  const multi = useMemo(() => programsOf(trace.nodes).size > 1, [trace.nodes]);
  const rootId = trace.root?.id;

  const apply = (animate: boolean) => {
    const g = layer.current;
    if (!g) return;
    const { k, x, y } = view.current;
    g.style.transition = animate && !reduced() ? "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)" : "none";
    g.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  };
  const fit = (animate: boolean) => {
    const svg = svgRef.current;
    if (!svg) return;
    const { width, height } = svg.getBoundingClientRect();
    if (!width || !height) return;
    const b = layout.bounds;
    const padX = 32;
    const padTop = 76; // clear the floating variable-trace pill toolbar
    const padBottom = 42;
    const k = Math.min(Math.max(Math.min((width - 2 * padX) / (b.x2 - b.x1), (height - padTop - padBottom) / (b.y2 - b.y1)), READABLE), 1.15);
    const tall = (b.y2 - b.y1) * k > height - padTop - padBottom;
    view.current = {
      k,
      x: width / 2 - ((b.x1 + b.x2) / 2) * k,
      y: tall ? padTop - b.y1 * k : padTop + (height - padTop - padBottom - (b.y2 - b.y1) * k) / 2 - b.y1 * k,
    };
    apply(animate);
  };
  const fitRef = useRef(fit);
  fitRef.current = fit;

  // Fit after every new trace, and when the canvas box changes size.
  useEffect(() => { fitRef.current(false); }, [layout]);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || typeof ResizeObserver === "undefined") return;
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => fitRef.current(false)); });
    ro.observe(svg);
    return () => { ro.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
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
    if ((e.target as Element).closest("[data-df-hit]")) return;
    drag.current = { x: e.clientX, y: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const g = drag.current;
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    g.moved = true;
    view.current = { ...view.current, x: view.current.x + dx, y: view.current.y + dy };
    g.x = e.clientX; g.y = e.clientY;
    apply(false);
  };
  const onUp = () => { const g = drag.current; drag.current = null; if (g && !g.moved) onPick(null); };
  const zoom = (f: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const { width, height } = svg.getBoundingClientRect();
    const { k, x, y } = view.current;
    const nk = Math.min(Math.max(k * f, 0.2), 3);
    view.current = { k: nk, x: width / 2 - ((width / 2 - x) / k) * nk, y: height / 2 - ((height / 2 - y) / k) * nk };
    apply(true);
  };

  const top = layout.bounds.y1 + 34;
  const cols = layout.cols.length ? layout.cols : [0];
  const pickedEdge = pick?.kind === "edge" ? pick.id : null;
  const pickedNode = pick?.kind === "node" ? pick.id : null;
  const dim = (ids: string[]) => (lit ? !ids.some((id) => lit.has(id)) : false);
  const litNodes = useMemo(() => {
    if (!lit) return null;
    const s = new Set<string>();
    for (const e of trace.edges) if (lit.has(e.id)) { s.add(e.source); s.add(e.target); }
    return s;
  }, [lit, trace.edges]);

  return (
    <div className="sx-paper absolute inset-0 overflow-hidden">
      <svg ref={svgRef} className="h-full w-full touch-none select-none" role="group"
        aria-label="Data-flow route: read left to right. Where the value comes from on the left, the variable in the middle, where it goes on the right. Select a line to see the COBOL statement."
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
        <ArrowDefs />
        <g ref={layer} style={{ transformOrigin: "0 0" }}>
          <g aria-hidden>
            <line x1={cols[0]! * COL_GAP - 120} x2={cols[cols.length - 1]! * COL_GAP + 120} y1={top} y2={top} style={{ stroke: "var(--sx-ink)", strokeWidth: 1 }} />
            {cols.map((c) => {
              const x = c * COL_GAP;
              const color = dirColor(c < 0 ? "up" : c > 0 ? "down" : "none");
              return (
                <g key={c}>
                  <line x1={x} x2={x} y1={top - 6} y2={top + 6} style={{ stroke: "var(--sx-ink)", strokeWidth: 1 }} />
                  <rect x={x - 15} y={top - 22} width={30} height={16} style={{ fill: "var(--sx-surface)", stroke: color, strokeWidth: 1.2 }} />
                  <text x={x} y={top - 10} textAnchor="middle" style={{ fill: color, fontFamily: MONO, fontSize: 10.5, fontWeight: 600 }}>{c > 0 ? `+${c}` : c < 0 ? `−${-c}` : "0"}</text>
                  <text x={x} y={top - 32} textAnchor="middle" style={{ fill: color, fontFamily: MONO, fontSize: 9.5, fontWeight: 600, letterSpacing: 1.4 }}>{COL_TITLE(c)}</text>
                </g>
              );
            })}
          </g>

          <g>
            {layout.wires.map((w) => (
              <Wire key={w.edge.id} w={w} picked={pickedEdge === w.edge.id} dimmed={dim([w.edge.id])}
                warn={edgeFindings(w.edge, trace.findings).length > 0}
                onPick={() => onPick({ kind: "edge", id: w.edge.id })} />
            ))}
          </g>

          {layout.boxes.map((b) => {
            const n = nodes.get(b.id);
            if (!n) return null;
            const isRoot = b.id === rootId;
            const pivot = !isRoot && onPivot ? () => onPivot(b.id) : undefined;
            return (
              <VarBox key={b.id} b={b} n={n} root={isRoot} multi={multi} picked={pickedNode === b.id}
                dimmed={Boolean(litNodes && !litNodes.has(b.id))}
                onPick={() => onPick({ kind: "node", id: b.id })}
                onPivot={pivot} />
            );
          })}
        </g>
      </svg>
      <div className="absolute right-3 top-3 flex flex-col border border-[var(--sx-ink)] bg-[var(--sx-surface)]">
        <button type="button" className="sx-icon-btn" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.25)}><Plus className="h-4 w-4" /></button>
        <button type="button" className="sx-icon-btn" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(0.8)}><Minus className="h-4 w-4" /></button>
        <button type="button" className="sx-icon-btn" aria-label="Fit the route" title="Fit the route" onClick={() => fit(true)}><Maximize className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

function Wire({ w, picked, dimmed, warn, onPick }: { w: DfWire; picked: boolean; dimmed: boolean; warn: boolean; onPick: () => void }) {
  const info = statusInfo(w.edge.status);
  const color = dirColor(w.dir === "both" ? "none" : w.dir);
  const label = `${w.edge.operation} · ${lineLabel(w.edge.site.evidence)}${warn ? " ⚠" : ""}`;
  const width = label.length * 6.3 + 12;
  const select = (e: { stopPropagation: () => void }) => { e.stopPropagation(); onPick(); };
  return (
    <g data-df-hit role="button" tabIndex={0} style={{ cursor: "pointer", opacity: dimmed ? 0.18 : 1, transition: "opacity 120ms" }}
      aria-label={`${w.edge.operation} at line ${w.edge.site.evidence.startLine}, ${info.label}${warn ? ", possible truncation" : ""}. Press Enter for the evidence.`}
      aria-pressed={picked}
      onClick={select} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(e); } }}>
      <title>{`${info.label}: ${info.tip}`}</title>
      <path d={w.d} style={{ fill: "none", stroke: "transparent", strokeWidth: 12 }} />
      <path className="df-line" d={w.d} markerEnd={`url(#sx-arrow-${w.dir === "both" ? "none" : w.dir})`}
        style={{ fill: "none", stroke: color, strokeWidth: picked ? 2.6 : 1.5, strokeDasharray: DASH[info.style], strokeLinejoin: "round" }} />
      <rect className="df-label" x={w.lx - width / 2} y={w.ly - 9} width={width} height={18}
        style={{ fill: "var(--sx-surface)", stroke: picked ? "var(--sx-ink)" : warn ? "var(--sx-warn-text)" : "var(--sx-hairline)", strokeWidth: picked ? 1.6 : 1 }} />
      <text x={w.lx} y={w.ly + 3.5} textAnchor="middle" style={{ fill: warn ? "var(--sx-warn-text)" : "var(--sx-ink)", fontFamily: MONO, fontSize: 10.5, fontWeight: 600 }}>{label}</text>
    </g>
  );
}

function VarBox({ b, n, root, multi, picked, dimmed, onPick, onPivot }: {
  b: DfBox; n: DfVariable; root: boolean; multi: boolean; picked: boolean; dimmed: boolean; onPick: () => void; onPivot?: () => void;
}) {
  const x = b.x - BOX_W / 2, y = b.y - BOX_H / 2;
  const line2 = multi ? n.program : n.pic ? `PIC ${n.pic}` : n.storage;
  const color = dirColor(b.col < 0 ? "up" : b.col > 0 ? "down" : "none");
  const select = (e: { stopPropagation: () => void }) => { e.stopPropagation(); onPick(); };
  const pivot = onPivot ? (e: { stopPropagation: () => void }) => { e.stopPropagation(); onPivot(); } : undefined;
  return (
    <g data-df-hit data-sx-key={b.id} role="button" tabIndex={0} aria-pressed={picked} className="sx-in-fade"
      aria-label={root ? `Traced variable ${n.name} in ${n.program}` : onPivot ? `Variable ${n.name} in ${n.program}. Click for details, double-click to pivot.` : `Variable ${n.name} in ${n.program}`}
      style={{ cursor: "pointer", opacity: dimmed ? 0.3 : 1, transition: "opacity 120ms", outline: "none" }}
      onClick={select} onDoubleClick={pivot} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(e); } }}>
      <title>{`${n.name} · ${n.program} · ${n.storage}${n.pic ? ` · PIC ${n.pic}` : ""}${onPivot ? " · Double-click to pivot" : ""}`}</title>
      {root ? (
        <>
          <rect x={x} y={y} width={BOX_W} height={BOX_H} style={{ fill: "var(--sx-field-bg)" }} />
          <text x={x + 12} y={y + 14} style={{ fill: "var(--sx-field-muted)", fontFamily: MONO, fontSize: 8.5, fontWeight: 600, letterSpacing: 1.4 }}>TRACED VARIABLE</text>
          <text x={x + 12} y={y + 30} style={{ fill: "var(--sx-field-fg)", fontFamily: MONO, fontSize: 12.5, fontWeight: 600 }}>{clip(n.name, 26)}</text>
          <text x={x + 12} y={y + 42} style={{ fill: "var(--sx-field-muted)", fontFamily: MONO, fontSize: 9 }}>{clip(`${n.program}${n.pic ? ` · PIC ${n.pic}` : ""}`, 32)}</text>
        </>
      ) : (
        <>
          <rect x={x} y={y} width={BOX_W} height={BOX_H} style={{ fill: "var(--sx-surface)", stroke: color, strokeWidth: picked ? 2.4 : 1.5 }} />
          <rect x={x} y={y} width={34} height={BOX_H} style={{ fill: color }} />
          <text x={x + 17} y={y + BOX_H / 2 + 3} textAnchor="middle" style={{ fill: "var(--sx-on-fill)", fontFamily: MONO, fontSize: 8.5, fontWeight: 600 }}>VAR</text>
          <text x={x + 42} y={y + 20} style={{ fill: "var(--sx-ink)", fontFamily: MONO, fontSize: 11.5, fontWeight: 600 }}>{clip(n.name, 24)}</text>
          <text x={x + 42} y={y + 35} style={{ fill: "var(--sx-ink-muted)", fontFamily: SANS, fontSize: 9.5 }}>{clip(line2, 30)}</text>
        </>
      )}
      {picked && <CropMarks b={b} />}
      <rect className="sx-focus" x={x - 3} y={y - 3} width={BOX_W + 6} height={BOX_H + 6} style={{ fill: "none" }} />
    </g>
  );
}

function CropMarks({ b }: { b: DfBox }) {
  const x1 = b.x - BOX_W / 2 - 5, x2 = b.x + BOX_W / 2 + 5, y1 = b.y - BOX_H / 2 - 5, y2 = b.y + BOX_H / 2 + 5;
  const d = `M${x1 + 8} ${y1}H${x1}V${y1 + 8}M${x2 - 8} ${y1}H${x2}V${y1 + 8}M${x1 + 8} ${y2}H${x1}V${y2 - 8}M${x2 - 8} ${y2}H${x2}V${y2 - 8}`;
  return <path d={d} style={{ fill: "none", stroke: "var(--sx-ink)", strokeWidth: 1.6 }} aria-hidden />;
}
