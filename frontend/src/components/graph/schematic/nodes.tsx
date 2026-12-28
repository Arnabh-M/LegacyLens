// SVG node and edge pieces of the schematic drawing (GRAPH_UI_PROMPT §5–6). Colours only via --sx-* vars.

import type { CSSProperties } from "react";

import type { GraphNode, NodeLabel } from "../../../api/types";
import { useSession } from "../../../store/session";
import { LABELS } from "../../../theme/labels";
import type { Box, Dir, Wire } from "./columns";

export const TAG: Partial<Record<NodeLabel, string>> = {
  Program: "PGM", Job: "JOB", Transaction: "TXN", Copybook: "CPY", Table: "TBL", Column: "COL", Field: "FLD",
  Paragraph: "PAR", Module: "MOD", Domain: "DOM", System: "SYS", BusinessRule: "RUL", Unknown: "?",
};

export const dirColor = (d: Dir) => (d === "up" ? "var(--sx-upstream)" : d === "down" ? "var(--sx-downstream)" : "var(--sx-ink)");
const MONO = "var(--sx-mono)";
const SANS = "var(--sx-sans)";

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Rule text in at most 4 lines of about 16 characters. */
export function wrap(text: string, width = 16, lines = 4): string[] {
  const out: string[] = [];
  let cur = "";
  for (const w of text.split(/\s+/)) {
    if ((cur ? `${cur} ${w}` : w).length > width && cur) { out.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
    if (out.length === lines) break;
  }
  if (out.length < lines && cur) out.push(cur);
  if (out.length === lines && text.length > out.join(" ").length) out[lines - 1] = clip(`${out[lines - 1]}…`, width + 1);
  return out;
}

function second(n: GraphNode, colName: string | undefined): string {
  const p = n.props;
  const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
  const r = typeof p.riskScore === "number" ? ` · ${p.riskScore}` : "";
  switch (n.label) {
    case "Program": return [s("domain"), s("type")].filter(Boolean).join(" · ") + r;
    case "Table": return colName ? `col ${colName}` : s("schema");
    case "Column": return s("table");
    case "Job": return s("schedule");
    case "Transaction": return s("description");
    case "Paragraph": return s("program");
    default: return "";
  }
}

/** Four L-shaped corner marks, 8 px long, 5 px outside the corners: the selected item. */
function CropMarks({ b }: { b: Box }) {
  const x1 = b.x - b.w / 2 - 5, x2 = b.x + b.w / 2 + 5, y1 = b.y - b.h / 2 - 5, y2 = b.y + b.h / 2 + 5;
  const d = `M${x1 + 8} ${y1}H${x1}V${y1 + 8}M${x2 - 8} ${y1}H${x2}V${y1 + 8}M${x1 + 8} ${y2}H${x1}V${y2 - 8}M${x2 - 8} ${y2}H${x2}V${y2 - 8}`;
  return <path className="sx-in-fade" d={d} style={{ fill: "none", stroke: "var(--sx-ink)", strokeWidth: 1.6 }} aria-hidden />;
}

export function NodeShape({ b, n, dir, selected, subject, colName }: {
  b: Box; n: GraphNode; dir: Dir; selected: boolean; subject: boolean; colName?: string;
}) {
  const theme = useSession((s) => s.theme);
  const typeColor = LABELS[n.label]?.color[theme] ?? dirColor(dir);
  const x = b.x - b.w / 2;
  const y = b.y - b.h / 2;
  const color = dirColor(dir);
  if (subject) {
    const p = n.props;
    const sub = n.label === "Field"
      ? [typeof p.pic === "string" ? p.pic : "", typeof p.copybook === "string" ? `in ${p.copybook}` : ""].filter(Boolean).join(" · ")
      : second(n, colName);
    return (
      <g>
        <rect x={x} y={y} width={b.w} height={b.h} rx={8}
          style={{ fill: "var(--sx-surface)", stroke: selected ? "var(--sx-brand)" : "var(--sx-ink-muted)", strokeWidth: selected ? 2.2 : 1.4 }} />
        <rect x={x + 1} y={y + 4} width={3} height={b.h - 8} rx={1.5} style={{ fill: typeColor }} />
        <text x={x + 12} y={y + 18} style={{ fill: "var(--sx-brand-text)", fontFamily: MONO, fontSize: 11, fontWeight: 600, letterSpacing: 0.8 }}>
          {n.label === "Field" ? "FIELD" : (TAG[n.label] ?? n.label).toUpperCase()}
        </text>
        <text x={x + 12} y={y + 37} style={{ fill: "var(--sx-ink)", fontFamily: MONO, fontSize: 13, fontWeight: 700 }}>{clip(n.name, 16)}</text>
        <text x={x + 12} y={y + 54} style={{ fill: "var(--sx-ink-muted)", fontFamily: MONO, fontSize: 11 }}>{clip(sub, 20)}</text>
        {selected && <CropMarks b={b} />}
      </g>
    );
  }
  if (n.label === "BusinessRule") {
    const num = n.name.replace(/^\D+/, "") || n.name;
    const text = typeof n.props.text === "string" ? n.props.text : n.name;
    return (
      <g>
        <rect x={x} y={y} width={b.w} height={b.h} rx={8} style={{ fill: "var(--sx-surface)", stroke: selected ? "var(--sx-brand)" : color, strokeWidth: selected ? 2.2 : 1.2 }} />
        <path d={`M${x + 8} ${y}H${x + 38}V${y + b.h}H${x + 8}A8 8 0 0 1 ${x} ${y + b.h - 8}V${y + 8}A8 8 0 0 1 ${x + 8} ${y}Z`}
          style={{ fill: "var(--sx-surface-alt)" }} />
        <rect x={x + 1} y={y + 4} width={3} height={b.h - 8} rx={1.5} style={{ fill: typeColor }} />
        <line x1={x + 38} y1={y} x2={x + 38} y2={y + b.h} style={{ stroke: "var(--sx-hairline)", strokeWidth: 1 }} />
        <text x={x + 21} y={y + 22} textAnchor="middle" style={{ fill: color, fontFamily: MONO, fontSize: 11, fontWeight: 600 }}>R</text>
        <text x={x + 21} y={y + 37} textAnchor="middle" style={{ fill: "var(--sx-ink)", fontFamily: MONO, fontSize: 11.5, fontWeight: 700 }}>{clip(num, 4)}</text>
        {wrap(text).map((line, i) => (
          <text key={i} x={x + 45} y={y + 14 + i * 12.5} style={{ fill: "var(--sx-ink)", fontFamily: SANS, fontSize: 11 }}>{line}</text>
        ))}
        {selected && <CropMarks b={b} />}
      </g>
    );
  }
  const line2 = second(n, colName);
  const muted = b.dotted;
  return (
    <g>
      <rect x={x} y={y} width={b.w} height={b.h} rx={8}
        style={{ fill: "var(--sx-surface)", stroke: selected ? "var(--sx-brand)" : muted ? "var(--sx-hairline)" : color, strokeWidth: selected ? 2.2 : 1.2, strokeDasharray: muted ? "2 3" : undefined }} />
      <path d={`M${x + 8} ${y}H${x + 34}V${y + b.h}H${x + 8}A8 8 0 0 1 ${x} ${y + b.h - 8}V${y + 8}A8 8 0 0 1 ${x + 8} ${y}Z`}
        style={{ fill: "var(--sx-surface-alt)" }} />
      <rect x={x + 1} y={y + 4} width={3} height={b.h - 8} rx={1.5} style={{ fill: typeColor }} />
      <line x1={x + 34} y1={y} x2={x + 34} y2={y + b.h} style={{ stroke: "var(--sx-hairline)", strokeWidth: 1 }} />
      <text x={x + 18} y={y + b.h / 2 + 3.5} textAnchor="middle" style={{ fill: muted ? "var(--sx-ink-muted)" : color, fontFamily: MONO, fontSize: 11, fontWeight: 600 }}>{TAG[n.label] ?? "?"}</text>
      <text x={x + 41} y={line2 ? y + 14.5 : y + b.h / 2 + 4} style={{ fill: "var(--sx-ink)", fontFamily: MONO, fontSize: 12, fontWeight: 700 }}>{clip(n.name, Math.floor((b.w - 46) / 7.2))}</text>
      {line2 && <text x={x + 41} y={y + 28} style={{ fill: "var(--sx-ink-muted)", fontFamily: SANS, fontSize: 11 }}>{clip(line2, Math.floor((b.w - 46) / 5.8))}</text>}
      {selected && <CropMarks b={b} />}
    </g>
  );
}

export function ClusterShape({ b, dir, label, sub }: { b: Box; dir: Dir; label: string; sub: string }) {
  const x = b.x - b.w / 2;
  const y = b.y - b.h / 2;
  const rule = b.h < 34;
  return (
    <g>
      <rect x={x} y={y} width={b.w} height={b.h} rx={8} style={{ fill: rule ? "none" : "var(--sx-surface)", stroke: dirColor(dir), strokeWidth: 1.2, strokeDasharray: "4 3" }} />
      {rule ? (
        <text x={b.x} y={b.y + 4} textAnchor="middle" style={{ fill: dirColor(dir), fontFamily: MONO, fontSize: 11.5, fontWeight: 600 }}>{label}</text>
      ) : (
        <>
          <text x={x + 10} y={y + 16} style={{ fill: dirColor(dir), fontFamily: MONO, fontSize: 12, fontWeight: 700 }}>{label}</text>
          <text x={x + 10} y={y + 30} style={{ fill: "var(--sx-ink-muted)", fontFamily: SANS, fontSize: 11 }}>{sub}</text>
        </>
      )}
    </g>
  );
}

export function ChipShape({ b, open }: { b: Box; open: boolean }) {
  const x = b.x - b.w / 2;
  const y = b.y - b.h / 2;
  return (
    <g>
      <rect x={x} y={y} width={b.w} height={b.h} rx={8} style={{ fill: "var(--sx-surface)", stroke: "var(--sx-hairline)", strokeWidth: 1.2, strokeDasharray: "2 3" }} />
      <text x={x + 10} y={y + 16} style={{ fill: "var(--sx-ink-muted)", fontFamily: MONO, fontSize: 12, fontWeight: 600 }}>{b.count} only include</text>
      <text x={x + 10} y={y + 30} style={{ fill: "var(--sx-ink-muted)", fontFamily: SANS, fontSize: 11 }}>{open ? "click to fold" : "copybook → recompile"}</text>
    </g>
  );
}

export function DiamondShape({ b }: { b: Box }) {
  const { x, y } = b;
  return (
    <g>
      <polygon points={`${x},${y - 10} ${x + 10},${y} ${x},${y + 10} ${x - 10},${y}`} style={{ fill: "var(--sx-flag)", stroke: "var(--sx-ink)", strokeWidth: 1.3 }} />
      <text x={x} y={y + 3.8} textAnchor="middle" style={{ fill: "var(--sx-flag-ink)", fontFamily: MONO, fontSize: 11, fontWeight: 700 }}>{b.letter ?? "?"}</text>
    </g>
  );
}

const DASH = { certain: undefined, inferred: "5 3", unresolved: "1.5 3" } as const;

export function WirePath({ w, animate, hot, dim = false }: { w: Wire; animate: boolean; hot: boolean; dim?: boolean }) {
  const color = w.confidence === "unresolved" ? "var(--sx-warn-text)" : dirColor(w.dir);
  const style: CSSProperties = {
    fill: "none", stroke: color, strokeWidth: hot ? 2.2 : 1.3,
    strokeOpacity: hot ? 1 : dim ? 0.14 : 0.62,
    strokeDasharray: DASH[w.confidence], strokeLinejoin: "round",
    transition: "stroke-opacity 140ms ease, stroke-width 140ms ease",
  };
  const marker = `url(#sx-arrow-${w.dir})`;
  const draws = animate && w.confidence === "certain";
  return (
    <path d={w.d} pathLength={draws ? 1 : undefined} className={draws ? "sx-draw" : undefined} style={style}
      markerEnd={w.arrow === "end" ? marker : undefined} markerStart={w.arrow === "start" ? `url(#sx-arrow-${w.dir}-rev)` : undefined} />
  );
}

export function ArrowDefs() {
  return (
    <defs>
      {(["up", "down", "none"] as const).flatMap((d) => [
        <marker key={d} id={`sx-arrow-${d}`} viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 1L10 5L0 9Z" style={{ fill: dirColor(d) }} />
        </marker>,
        <marker key={`${d}-r`} id={`sx-arrow-${d}-rev`} viewBox="0 0 10 10" refX="0" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M10 1L0 5L10 9Z" style={{ fill: dirColor(d) }} />
        </marker>,
      ])}
    </defs>
  );
}
