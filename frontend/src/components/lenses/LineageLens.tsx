import { useEffect, useMemo, useRef, useState } from "react";

import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { LABELS } from "../../theme/labels";
import { buildFlow, flowHeight, layoutFlow, linkPath, NODE_W, type FlowKind } from "./lineage";
import type { LensResult } from "./result";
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

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { if (e) setSize({ w: e.contentRect.width, h: e.contentRect.height }); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** Data lineage as a Sankey: data items → programs (and columns) → tables → jobs. Link width =
 * how many links it stands for. Click a block to select it everywhere. */
export function LineageLens({ result }: { result: LensResult }) {
  const theme = useSession((s) => s.theme);
  const selected = useGraph((s) => s.selected);
  const flow = useMemo(() => buildFlow(result), [result]);
  const [box, size] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);
  const pad = { x: 16, y: 12 };
  const width = Math.max(320, size.w - 2 * pad.x);
  const height = flowHeight(flow, Math.max(200, size.h - 2 * pad.y));
  const lay = useMemo(() => layoutFlow(flow, width, height), [flow, width, height]);
  const focus = hover ?? (selected && flow.nodes.some((n) => n.id === selected) ? selected : null);
  const near = (l: { source: string; target: string }) => focus === null || l.source === focus || l.target === focus;
  const kinds = [...new Set(flow.links.map((l) => l.kind))];
  const name = new Map(flow.nodes.map((n) => [n.id, n.name]));
  const last = flow.columns.length - 1;

  if (flow.links.length === 0) {
    return (
      <div className="p-6 text-[13px] text-muted">
        <p className="font-semibold text-ink">No data flow in this result.</p>
        <p className="mt-1">Lineage shows how a data item flows: data item → programs → tables → jobs. Open the impact of a data item (for example CUST-ACCT-NO) or a table to see one.</p>
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-4 py-2.5 text-xs">
        {kinds.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5 text-muted">
            <svg width="22" height="8" aria-hidden><line x1="1" y1="4" x2="21" y2="4" className={KIND[k].stroke} strokeWidth={4} strokeDasharray={KIND[k].dash} /></svg>
            {KIND[k].text}
          </span>
        ))}
        <span className="ml-auto text-muted">Width = number of links</span>
      </div>
      <svg width={width + 2 * pad.x} height={26} className="shrink-0" aria-hidden>
        {flow.columns.map((c, i) => {
          const x = pad.x + (last === 0 ? 0 : (i * (width - NODE_W)) / last);
          const anchor = i === 0 || last === 0 ? "start" : i === last ? "end" : "middle";
          return (
            <text key={c} x={anchor === "end" ? x + NODE_W : anchor === "middle" ? x + NODE_W / 2 : x} y={18} textAnchor={anchor}
              className="fill-muted text-[11px] font-semibold uppercase tracking-wider">{c}</text>
          );
        })}
      </svg>
      <div ref={box} className="min-h-0 flex-1 overflow-auto">
        <svg width={width + 2 * pad.x} height={height + 2 * pad.y} role="img"
          aria-label={`Lineage: ${flow.nodes.length} items in ${flow.columns.length} columns (${flow.columns.join(", ")}), ${flow.links.length} flows`}>
          <g transform={`translate(${pad.x},${pad.y})`}>
            {lay.links.map((l) => (
              <path key={`${l.source}|${l.target}`} d={linkPath(l)} fill="none" className={KIND[l.kind].stroke}
                strokeWidth={l.w} strokeDasharray={KIND[l.kind].dash} strokeOpacity={near(l) ? (focus ? 0.85 : 0.45) : 0.1}>
                <title>{`${name.get(l.source)} → ${name.get(l.target)}: ${KIND[l.kind].text} (${l.value} link${l.value === 1 ? "" : "s"})`}</title>
              </path>
            ))}
            {lay.nodes.map((n) => {
              const right = n.col < last || last === 0;
              const dim = focus !== null && focus !== n.id && !flow.links.some((l) => near(l) && (l.source === n.id || l.target === n.id));
              return (
                <g key={n.id} className="cursor-pointer" opacity={dim ? 0.35 : 1}
                  onClick={() => selectEverywhere(n.id)} onMouseEnter={() => setHover(n.id)} onMouseLeave={() => setHover(null)}>
                  <rect x={n.x} y={n.y} width={NODE_W} height={n.h} rx={2} fill={LABELS[n.label].color[theme]}
                    className={n.id === selected ? "stroke-ink" : ""} strokeWidth={n.id === selected ? 2 : 0} />
                  <text x={right ? n.x + NODE_W + 6 : n.x - 6} y={n.y + n.h / 2} dy="0.35em" textAnchor={right ? "start" : "end"}
                    className={`fill-ink font-mono text-[11px] ${n.id === selected ? "font-bold" : ""}`}
                    style={{ paintOrder: "stroke", stroke: "var(--ll-surface)", strokeWidth: 3 }}>
                    {n.name}
                  </text>
                  <title>{`${n.name} (${LABELS[n.label].plain}): ${n.value} link${n.value === 1 ? "" : "s"}`}</title>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      {flow.unlinked > 0 && (
        <p className="border-t border-line px-4 py-2 text-xs text-muted">
          {flow.unlinked} item{flow.unlinked === 1 ? " has" : "s have"} no data-flow link here (business rules, calls between programs, steps): see the Table or Cards lens.
        </p>
      )}
    </div>
  );
}
