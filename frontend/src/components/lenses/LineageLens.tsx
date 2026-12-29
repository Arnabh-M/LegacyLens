import { Activity, ChevronDown, Loader2, Maximize, Minus, Plus, Waypoints } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useGraph } from "../../store/graph";
import { useLens } from "../../store/lens";
import { useSession } from "../../store/session";
import { LABELS } from "../../theme/labels";
import { startImpact } from "../impact/start";
import { Button } from "../ui/Button";
import {
  buildFlow, clampZoom, fitTransform, flowHeight, layoutFlow, linkPath, NODE_W,
  stageCounts, stageHeading, traceChain, traceLinkChain, type FlowKind,
} from "./lineage";
import type { LensResult } from "./result";
import { resolveSampleFieldId } from "./sampleField";
import { selectEverywhere } from "./select";

const KIND: Record<FlowKind, { text: string; stroke: string; dash?: string }> = {
  uses: { text: "uses the data item", stroke: "stroke-ok" },
  includes: { text: "includes its layout (copybook) only", stroke: "stroke-line-strong", dash: "4 3" },
  stored: { text: "is stored in", stroke: "stroke-line-strong" },
  column: { text: "is a column of", stroke: "stroke-line-strong" },
  reads: { text: "reads", stroke: "stroke-info" },
  writes: { text: "writes", stroke: "stroke-warn" },
  readwrite: { text: "reads and writes", stroke: "stroke-accent" },
  runs: { text: "is run by", stroke: "stroke-muted" },
  starts: { text: "is started by", stroke: "stroke-muted" },
};

const TRANSITION = "opacity 160ms cubic-bezier(0.22, 1, 0.36, 1)";

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setSize({ w: e.contentRect.width, h: e.contentRect.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Living Sankey data lineage: fields → programs (and columns) → tables → jobs. */
export function LineageLens({ result, program }: { result: LensResult; program?: string }) {
  const theme = useSession((s) => s.theme);
  const selected = useGraph((s) => s.selected);
  const setLens = useLens((s) => s.setLens);
  const flow = useMemo(() => buildFlow(result), [result]);
  const counts = useMemo(() => stageCounts(flow), [flow]);

  const [box, size] = useSize<HTMLDivElement>();
  const [hoverNode, setHoverNode] = useState<string | null>(null);
  const [hoverLink, setHoverLink] = useState<{ source: string; target: string; kind: FlowKind } | null>(null);
  const [flowOn, setFlowOn] = useState(true);
  const [legendOpen, setLegendOpen] = useState(false);
  const [sampling, setSampling] = useState(false);
  const [sampleError, setSampleError] = useState<string | null>(null);
  const [vp, setVp] = useState({ k: 1, x: 0, y: 0 });
  const legendRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!legendOpen) return;
    const onDown = (e: MouseEvent) => { if (!legendRef.current?.contains(e.target as Node)) setLegendOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setLegendOpen(false); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true); };
  }, [legendOpen]);

  const dragRef = useRef<{ active: boolean; moved: boolean; sx: number; sy: number; ox: number; oy: number }>({
    active: false, moved: false, sx: 0, sy: 0, ox: 0, oy: 0,
  });
  const suppressClick = useRef(false);
  const didInitFit = useRef(false);

  const pad = { x: 24, y: 40 };
  const layoutW = Math.max(520, size.w ? size.w - 2 * pad.x : 720);
  const layoutH = flowHeight(flow, Math.max(260, size.h ? size.h - 2 * pad.y - 36 : 360));
  const contentW = layoutW + 2 * pad.x;
  const contentH = layoutH + 2 * pad.y;
  const lay = useMemo(() => layoutFlow(flow, layoutW, layoutH), [flow, layoutW, layoutH]);

  const fitView = useCallback(() => {
    if (!size.w || !size.h) return;
    setVp(fitTransform(contentW, contentH, size.w, size.h, 16));
  }, [contentW, contentH, size.w, size.h]);

  // Auto-fit when a new flow loads or first layout dimensions settle.
  useEffect(() => {
    didInitFit.current = false;
  }, [flow]);

  useEffect(() => {
    if (!didInitFit.current && size.w > 0 && size.h > 0 && flow.links.length > 0) {
      didInitFit.current = true;
      fitView();
    }
  }, [size.w, size.h, flow.links.length, fitView]);

  // Cursor-anchored wheel zoom with non-passive listener so e.preventDefault() always works.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setVp((prev) => {
        const nk = clampZoom(prev.k * factor);
        const ratio = nk / prev.k;
        return { k: nk, x: mx - (mx - prev.x) * ratio, y: my - (my - prev.y) * ratio };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [box]);

  const zoomCenter = (factor: number) => {
    const cx = (size.w || 600) / 2;
    const cy = (size.h || 400) / 2;
    setVp((prev) => {
      const nk = clampZoom(prev.k * factor);
      const ratio = nk / prev.k;
      return { k: nk, x: cx - (cx - prev.x) * ratio, y: cy - (cy - prev.y) * ratio };
    });
  };

  // Full-chain spotlighting (hover node > hover ribbon > selected node in flow).
  const activeNode = hoverNode ?? (!hoverLink && selected && flow.nodes.some((n) => n.id === selected) ? selected : null);
  const trace = useMemo(() => {
    if (hoverLink) return traceLinkChain(flow, hoverLink.source, hoverLink.target);
    if (activeNode) return traceChain(flow, activeNode);
    return null;
  }, [flow, hoverLink, activeNode]);

  const nameById = useMemo(() => new Map(flow.nodes.map((n) => [n.id, n.name])), [flow.nodes]);
  const last = flow.columns.length - 1;

  const runSampleLineage = async () => {
    setSampling(true);
    setSampleError(null);
    try {
      const id = await resolveSampleFieldId();
      if (!id) {
        setSampleError("No field found in the active database yet.");
        return;
      }
      await startImpact(id);
    } catch {
      setSampleError("Could not start sample lineage trace.");
    } finally {
      setSampling(false);
    }
  };

  if (flow.links.length === 0 && program) {
    return (
      <p className="p-6 text-[13px] text-muted">
        <span className="font-mono font-semibold text-ink">{program}</span> has no tables, copybooks, jobs or screen actions linked to it, so there is no data flow to draw.
      </p>
    );
  }

  if (flow.links.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="ll-panel max-w-md p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted">
            <Waypoints className="h-4 w-4 text-accent-text" aria-hidden /> Data Lineage Blueprint
          </div>
          <p className="mt-2 text-[14px] font-semibold text-ink">No data flow in this view yet.</p>
          <p className="mt-1 text-[13px] text-muted">
            Lineage traces left-to-right across stages: fields &amp; copybooks → programs &amp; columns → data stores → batch jobs.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button size="sm" tone="primary" onClick={() => void runSampleLineage()} disabled={sampling}>
              {sampling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Waypoints className="h-3.5 w-3.5" />}
              {sampling ? "Tracing field…" : "Trace sample field lineage"}
            </Button>
            {sampleError && <span className="text-xs text-danger">{sampleError}</span>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col">
      {/* Non-overlapping top toolbar so stage headers like JOBS & SCREENS remain 100% clear */}
      <div className="relative z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line bg-raised/40 px-4 py-1.5">
        <span className="font-mono text-[11.5px] text-muted">
          {flow.columns.length} stages · {flow.links.length} flows
        </span>
        <div ref={legendRef} className="relative">
          <div className="flex items-center rounded-md border border-line-strong bg-surface">
            <button type="button" className="flex h-7 items-center gap-1 rounded-l-md px-2.5 text-xs font-medium text-ink hover:bg-raised"
              title="Fit lineage diagram" onClick={fitView}>
              <Maximize className="h-3.5 w-3.5" /> Fit
            </button>
            <span className="h-4 w-px bg-line" aria-hidden />
            <button type="button" className="flex h-7 w-7 items-center justify-center text-ink hover:bg-raised"
              aria-label="Zoom out" title="Zoom out" onClick={() => zoomCenter(0.8)}>
              <Minus className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[44px] text-center font-mono text-[11.5px] text-muted">{Math.round(vp.k * 100)}%</span>
            <button type="button" className="flex h-7 w-7 items-center justify-center text-ink hover:bg-raised"
              aria-label="Zoom in" title="Zoom in" onClick={() => zoomCenter(1.25)}>
              <Plus className="h-3.5 w-3.5" />
            </button>
            <span className="h-4 w-px bg-line" aria-hidden />
            <button type="button" aria-pressed={flowOn}
              className={`flex h-7 items-center gap-1 px-2.5 text-xs font-medium hover:bg-raised ${flowOn ? "text-accent-text" : "text-muted"}`}
              title="Toggle directional flow animation" onClick={() => setFlowOn((v) => !v)}>
              <Activity className="h-3.5 w-3.5" /> Flow
            </button>
            <span className="h-4 w-px bg-line" aria-hidden />
            <button type="button" aria-haspopup="dialog" aria-expanded={legendOpen}
              className={`flex h-7 items-center gap-1 rounded-r-md px-2.5 text-xs font-medium hover:bg-raised ${legendOpen ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}
              title="Show flow legend" onClick={() => setLegendOpen((v) => !v)}>
              Legend <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            </button>
          </div>
          {legendOpen && (
            <div role="dialog" aria-label="Lineage flow legend"
              className="ll-panel sx-pop-in absolute right-0 top-9 z-30 w-72 rounded-lg border border-line-strong bg-surface p-3 text-xs shadow-xl">
              <div className="mb-2 flex items-center justify-between border-b border-line pb-1.5">
                <span className="font-semibold text-ink">Flow legend</span>
                <span className="text-[11px] text-muted">Width = link count</span>
              </div>
              <ul className="grid gap-1.5">
                {[...new Set(flow.links.map((l) => l.kind))].map((k) => (
                  <li key={k} className="flex items-center gap-2 text-ink">
                    <svg width="24" height="8" aria-hidden className="shrink-0">
                      <line x1="1" y1="4" x2="23" y2="4" className={KIND[k].stroke} strokeWidth={4} strokeDasharray={KIND[k].dash} />
                    </svg>
                    <span>{KIND[k].text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <div
        ref={box}
        className="relative min-h-0 flex-1 overflow-hidden select-none"
        style={{ cursor: dragRef.current.active ? "grabbing" : "grab" }}
        onPointerDown={(e) => {
          if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
          dragRef.current = { active: true, moved: false, sx: e.clientX, sy: e.clientY, ox: vp.x, oy: vp.y };
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d.active) return;
          const dx = e.clientX - d.sx;
          const dy = e.clientY - d.sy;
          if (!d.moved && Math.hypot(dx, dy) > 4) {
            d.moved = true;
            // Only a real drag takes the pointer: capturing on press would swallow node clicks.
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          if (d.moved) setVp((prev) => ({ ...prev, x: d.ox + dx, y: d.oy + dy }));
        }}
        onPointerUp={(e) => {
          if (dragRef.current.moved) suppressClick.current = true;
          dragRef.current.active = false;
          if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
            (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
          }
        }}
      >
        <svg
          width="100%"
          height="100%"
          role="img"
          aria-label={`Lineage: ${flow.nodes.length} items in ${flow.columns.length} columns (${flow.columns.join(", ")}), ${flow.links.length} flows`}
        >
          <g transform={`translate(${vp.x}, ${vp.y}) scale(${vp.k})`}>
            {/* Stage vertical guides & drafting headers */}
            {flow.columns.map((c, i) => {
              const colX = pad.x + (last === 0 ? 0 : (i * (layoutW - NODE_W)) / last);
              const anchor = i === 0 || last === 0 ? "start" : i === last ? "end" : "middle";
              const tx = anchor === "end" ? colX + NODE_W : anchor === "middle" ? colX + NODE_W / 2 : colX;
              return (
                <g key={c}>
                  <line
                    x1={colX + NODE_W / 2} y1={pad.y - 8}
                    x2={colX + NODE_W / 2} y2={pad.y + layoutH + 8}
                    className="stroke-line" strokeDasharray="3 4" strokeOpacity={0.7}
                  />
                  <text
                    x={tx} y={20} textAnchor={anchor}
                    className="fill-muted font-mono text-[11.5px] font-semibold tracking-[0.12em]"
                  >
                    {stageHeading(c)} ({counts[i] ?? 0})
                  </text>
                </g>
              );
            })}

            <g transform={`translate(${pad.x},${pad.y})`}>
              {/* Base Sankey ribbons */}
              {lay.links.map((l) => {
                const key = `${l.source}|${l.target}`;
                const inChain = trace ? trace.links.has(key) : true;
                const op = trace ? (inChain ? 0.92 : 0.12) : 0.56;
                const d = linkPath(l);
                return (
                  <g key={key}>
                    <path
                      d={d}
                      fill="none"
                      className={KIND[l.kind].stroke}
                      strokeWidth={l.w}
                      strokeDasharray={KIND[l.kind].dash}
                      strokeOpacity={op}
                      style={{ transition: TRANSITION, cursor: "pointer" }}
                      onMouseEnter={() => setHoverLink({ source: l.source, target: l.target, kind: l.kind })}
                      onMouseLeave={() => setHoverLink(null)}
                    >
                      <title>{`${nameById.get(l.source)} → ${nameById.get(l.target)}: ${KIND[l.kind].text} (${l.value} link${l.value === 1 ? "" : "s"})`}</title>
                    </path>
                    {flowOn && (
                      <path
                        d={d}
                        fill="none"
                        pointerEvents="none"
                        className="ll-flow-line stroke-surface"
                        data-active={trace && inChain ? "true" : undefined}
                        strokeWidth={Math.max(1.2, Math.min(3, l.w * 0.35))}
                        strokeOpacity={trace ? (inChain ? 0.72 : 0.05) : 0.32}
                        style={{ transition: TRANSITION }}
                      />
                    )}
                  </g>
                );
              })}

              {/* Sankey stage nodes */}
              {lay.nodes.map((n) => {
                const right = n.col < last || last === 0;
                const inChain = trace ? trace.nodes.has(n.id) : true;
                const isFocus = n.id === selected || n.id === hoverNode;
                return (
                  <g
                    key={n.id}
                    className="cursor-pointer"
                    opacity={trace ? (inChain ? 1 : 0.12) : 1}
                    style={{ transition: TRANSITION }}
                    onClick={() => {
                      if (suppressClick.current) { suppressClick.current = false; return; }
                      selectEverywhere(n.id);
                    }}
                    onMouseEnter={() => setHoverNode(n.id)}
                    onMouseLeave={() => setHoverNode(null)}
                  >
                    {trace && inChain && (
                      <rect
                        x={n.x - 2} y={n.y - 2} width={NODE_W + 4} height={n.h + 4} rx={3}
                        fill="none" className="stroke-ink" strokeWidth={isFocus ? 2 : 1} strokeOpacity={0.75}
                      />
                    )}
                    <rect
                      x={n.x} y={n.y} width={NODE_W} height={n.h} rx={2}
                      fill={LABELS[n.label].color[theme]}
                      className={n.id === selected ? "stroke-ink" : ""}
                      strokeWidth={n.id === selected ? 2 : 0}
                    />
                    <text
                      x={right ? n.x + NODE_W + 6 : n.x - 6}
                      y={n.y + n.h / 2}
                      dy="0.35em"
                      textAnchor={right ? "start" : "end"}
                      className={`fill-ink font-mono text-[12px] ${isFocus ? "font-bold" : ""}`}
                      style={{ paintOrder: "stroke", stroke: "var(--sx-paper, var(--ll-canvas))", strokeWidth: 3.5, strokeLinejoin: "round" }}
                    >
                      {n.name}
                    </text>
                    <title>{`${n.name} (${LABELS[n.label].plain}): ${n.value} link${n.value === 1 ? "" : "s"}`}</title>
                  </g>
                );
              })}
            </g>
          </g>
        </svg>

        {/* Permanently mounted bottom-left inspection readout bar */}
        <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-line bg-surface/95 px-2.5 py-1.5 font-mono text-[12px] text-muted">
          {hoverLink ? (
            <span>
              <span className="font-semibold text-ink">{nameById.get(hoverLink.source)} → {nameById.get(hoverLink.target)}</span>
              {" · "}{KIND[hoverLink.kind].text}
              {trace ? ` · ${trace.upstreamCount} upstream · ${trace.downstreamCount} downstream` : ""}
            </span>
          ) : activeNode && trace ? (
            <span>
              <span className="font-semibold text-ink">{nameById.get(activeNode)}</span>
              {` · ${trace.upstreamCount} upstream · ${trace.downstreamCount} downstream`}
            </span>
          ) : (
            <span>
              Hover to trace full chain · Drag to pan · Scroll to zoom
            </span>
          )}
        </div>
      </div>

      {flow.unlinked > 0 && (
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          {flow.unlinked} item{flow.unlinked === 1 ? " has" : "s have"} no data-flow link here (business rules, calls between programs, steps): see{" "}
          <button type="button" onClick={() => setLens("table")} className="font-medium text-ink underline decoration-line-strong underline-offset-2 hover:text-accent-text">
            List
          </button>{" "}
          or{" "}
          <button type="button" onClick={() => setLens("cards")} className="font-medium text-ink underline decoration-line-strong underline-offset-2 hover:text-accent-text">
            Cards
          </button>.
        </p>
      )}
    </div>
  );
}
