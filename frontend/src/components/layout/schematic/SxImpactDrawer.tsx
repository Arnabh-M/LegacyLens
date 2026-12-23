import { ChevronDown, ChevronUp, CircleStop, Loader2, RotateCw, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { ChangeType, FieldImpactResult, GraphEdge, ImpactDirection } from "../../../api/types";
import { useGraph } from "../../../store/graph";
import { isFieldMode, useImpact } from "../../../store/impact";
import { useSession } from "../../../store/session";
import { displayName } from "../../../theme/labels";
import { unresolvedLetters } from "../../graph/schematic/drawing";
import { candidates, honesty } from "../../impact/summary";
import { VerifiedCalls, VerifyCall } from "../../impact/VerifyCall";
import { ImpactTabs } from "../../impact/ImpactTabs";
import { ActionBar, useActionFocus } from "../../impact/ActionPlan";
import { IMPACT_EXPORTS } from "../../report/exports";
import { ExportMenu } from "../../report/ExportMenu";
import { FollowUps } from "../../ask/FollowUps";
import { Label } from "./SxTopBar";

const DIRS: { id: ImpactDirection; label: string; hint: string }[] = [
  { id: "up", label: "Up", hint: "What it depends on: callers, jobs, data feeders" },
  { id: "down", label: "Down", hint: "What it affects: programs it calls, data it writes" },
  { id: "both", label: "Both", hint: "Upstream and downstream" },
];
const CHANGES: { id: ChangeType; label: string }[] = [
  { id: "length", label: "Length change" }, { id: "type", label: "Type change" },
  { id: "rename", label: "Rename" }, { id: "delete", label: "Remove the field" },
];

/** What a change reaches: five big numerals, from the API's own counts (never invented). */
export function useReach() {
  const result = useImpact((s) => s.result);
  const nodes = useImpact((s) => s.nodes);
  const unresolved = useImpact((s) => s.unresolved);
  const f = result as FieldImpactResult | null;
  if (f?.counts) {
    const c = f.counts;
    return [
      { n: c.programsUsing, label: "programs", sub: c.programsIncludeOnly ? `+${c.programsIncludeOnly} include only` : "", dir: "up" },
      { n: c.tables, label: "tables", sub: "", dir: "down" },
      { n: c.rules, label: "rules", sub: "", dir: "down" },
      { n: c.jobs, label: "jobs", sub: c.transactions ? `+${c.transactions} transaction${c.transactions === 1 ? "" : "s"}` : "", dir: "up" },
      { n: c.unresolved, label: "unresolved", sub: "calls", dir: "none" },
    ] as const;
  }
  // Generic impact (or still streaming): count what has arrived, by type.
  const by: Record<string, number> = result?.summary.byLabel ?? {};
  const live = (l: string) => by[l] ?? Object.values(nodes).filter((n) => n.label === l && n.hop).length;
  return [
    { n: live("Program"), label: "programs", sub: "", dir: "up" },
    { n: live("Table"), label: "tables", sub: "", dir: "down" },
    { n: live("BusinessRule"), label: "rules", sub: "", dir: "down" },
    { n: live("Job"), label: "jobs", sub: live("Transaction") ? `+${live("Transaction")} transactions` : "", dir: "up" },
    { n: result ? live("Unknown") : unresolved.length, label: "unresolved", sub: "calls", dir: "none" },
  ] as const;
}

const NUM_COLOR = { up: "var(--sx-upstream)", down: "var(--sx-downstream)", none: "var(--sx-ink)" } as const;

/** The impact drawer (GRAPH_UI_PROMPT §8): reach controls · what a change reaches + honesty meter ·
 * what we could not resolve + export. The action bar (D-076) sits under the header; "Action plan"
 * shows the four buckets with the test scope / reached / unresolved tabs. */
export function SxImpactDrawer({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const p = useImpact((s) => s.params);
  const status = useImpact((s) => s.status);
  const result = useImpact((s) => s.result);
  const exit = useImpact((s) => s.exit);
  const role = useSession((s) => s.role) ?? "architect";
  const [view, setView] = useState<"summary" | "checklist">("summary");
  const reach = useReach();
  // A click on a count in the action bar switches to the action plan.
  const focus = useActionFocus((s) => s.n);
  useEffect(() => { if (focus) setView("checklist"); }, [focus]);
  if (!p) return null;
  const field = isFieldMode(p);

  const header = (
    <header className="flex h-9 shrink-0 items-center gap-3 border-b border-[var(--sx-hairline)] px-4">
      <h2 className="min-w-0 truncate text-[13px] font-semibold">
        {field ? "What breaks if " : "Impact of "}<span className="sx-mono">{displayName(p.startLabel, p.startName, role)}</span>{field ? " changes?" : ""}
      </h2>
      <Progress />
      {collapsed && (
        <span className="sx-mono hidden min-w-0 truncate text-[12px] text-[var(--sx-ink-muted)] lg:inline">
          {reach.map((r) => `${r.n} ${r.label}`).join(" · ")}
        </span>
      )}
      <span className="ml-auto flex shrink-0 items-center gap-2" data-tour="impact-actions">
        {!collapsed && (
          <span role="group" aria-label="Drawer view" className="sx-seg">
            <button type="button" aria-pressed={view === "summary"} onClick={() => setView("summary")}>Summary</button>
            <button type="button" aria-pressed={view === "checklist"} onClick={() => setView("checklist")}>Action plan</button>
          </span>
        )}
        <ExportMenu items={IMPACT_EXPORTS} disabled={!result || status === "running"} why={status === "running" ? "Wait for the trace to finish" : "Nothing to export yet"} />
        <button type="button" className="sx-icon-btn" aria-expanded={!collapsed} aria-label={collapsed ? "Expand the drawer (\\)" : "Collapse the drawer (\\)"} onClick={onToggle}>
          {collapsed ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
        <button type="button" className="sx-btn h-7" onClick={exit}><X className="h-3.5 w-3.5" aria-hidden /> Back to map</button>
      </span>
    </header>
  );

  return (
    <section aria-label="Impact analysis" data-tour="impact" className="flex h-full flex-col bg-[var(--sx-surface)]">
      {header}
      {!collapsed && status !== "error" && <ActionBar />}
      <div className={`min-h-0 flex-1 ${collapsed ? "hidden" : view === "summary" ? "flex" : "hidden"}`}>
        <Reach field={field} />
        <Reaches />
        <Unresolved />
      </div>
      {!collapsed && view === "checklist" && <div className="min-h-0 flex-1">{status === "error" ? <Failed /> : <ImpactTabs />}</div>}
    </section>
  );
}

function Reach({ field }: { field: boolean }) {
  const p = useImpact((s) => s.params)!;
  const update = useImpact((s) => s.update);
  const result = useImpact((s) => s.result);
  const max = field ? 3 : 5;
  const depth = Math.min(p.depth, max);
  return (
    <div className="flex w-[262px] shrink-0 flex-col gap-2 overflow-y-auto overflow-x-hidden border-r border-[var(--sx-hairline)] px-5 py-2.5">
      <Label>Reach</Label>
      <div>
        <div className="mb-1.5 flex justify-between text-[12px]"><span>Depth</span><span className="sx-mono font-semibold">{depth} hop{depth === 1 ? "" : "s"}</span></div>
        <DepthTicks value={depth} max={max} onChange={(d) => update({ depth: d })} />
      </div>
      {field ? (
        <ChangeControls pic={(result as FieldImpactResult | null)?.pic ?? null} />
      ) : (
        <div role="group" aria-label="Direction" className="sx-seg self-start">
          {DIRS.map((d) => <button key={d.id} type="button" title={d.hint} aria-pressed={p.direction === d.id} onClick={() => update({ direction: d.id })}>{d.label}</button>)}
        </div>
      )}
      <label className="flex items-center gap-2 text-[12px]">
        <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--sx-ink)]" checked={p.includeInferred} onChange={(e) => update({ includeInferred: e.target.checked })} />
        <span className="whitespace-nowrap">Inferred too <span className="text-[var(--sx-ink-muted)]">(dashed)</span></span>
      </label>
    </div>
  );
}

/** A 1–5 tick slider: a real range input (keyboard, screen readers) drawn as a ruler. */
function DepthTicks({ value, max, onChange }: { value: number; max: number; onChange: (d: number) => void }) {
  const W = 210;
  const x = (d: number) => 6 + ((d - 1) / Math.max(max - 1, 1)) * (W - 12);
  return (
    <div className="relative h-5" style={{ width: W }}>
      <svg width={W} height={20} aria-hidden className="absolute inset-0">
        <line x1={6} x2={W - 6} y1={10} y2={10} style={{ stroke: "var(--sx-hairline)", strokeWidth: 3 }} />
        <line x1={6} x2={x(value)} y1={10} y2={10} style={{ stroke: "var(--sx-ink)", strokeWidth: 3 }} />
        {Array.from({ length: max }, (_, i) => <line key={i} x1={x(i + 1)} x2={x(i + 1)} y1={4} y2={16} style={{ stroke: "var(--sx-ink)", strokeWidth: 1.2 }} />)}
        <rect x={x(value) - 6} y={3} width={12} height={14} style={{ fill: "var(--sx-ink)" }} />
      </svg>
      <input type="range" min={1} max={max} step={1} value={value} aria-label="Depth in hops" aria-valuetext={`${value} hops`}
        onChange={(e) => onChange(Number(e.target.value))} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
    </div>
  );
}

function ChangeControls({ pic }: { pic: string | null }) {
  const p = useImpact((s) => s.params)!;
  const update = useImpact((s) => s.update);
  const [draft, setDraft] = useState(p.newPic);
  useEffect(() => setDraft(p.newPic), [p.newPic]);
  const apply = () => { if (draft.trim() !== p.newPic) update({ newPic: draft.trim() }); };
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-1.5">
      <select aria-label="Kind of change" value={p.changeType} onChange={(e) => update({ changeType: e.target.value as ChangeType })}
        className="border border-[var(--sx-ink)] bg-[var(--sx-surface)] px-2 py-1 text-[12px] text-[var(--sx-ink)]">
        {CHANGES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      {(p.changeType === "length" || p.changeType === "type") && (
        <label className="flex items-center gap-2 text-[12px]">
          <span className="sx-mono whitespace-nowrap text-[var(--sx-ink-muted)]">{pic ?? "PIC"} →</span>
          <input className="sx-mono min-w-0 flex-1 border border-[var(--sx-ink)] bg-[var(--sx-surface)] px-2 py-1 text-[12px]" placeholder="9(12)" value={draft} maxLength={30}
            onChange={(e) => setDraft(e.target.value.replace(/[^A-Za-z0-9() .,+-]/g, ""))} onBlur={apply} onKeyDown={(e) => { if (e.key === "Enter") apply(); }} aria-label="New PIC clause" />
        </label>
      )}
    </div>
  );
}

function Reaches() {
  const reach = useReach();
  const edges = useImpact((s) => s.edges);
  const result = useImpact((s) => s.result);
  const truncated = useImpact((s) => s.truncated);
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-2 overflow-y-auto overflow-x-hidden border-r border-[var(--sx-hairline)] px-5 py-2.5">
      <Label>What a change reaches</Label>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-2">
        {reach.map((r) => (
          <div key={r.label}>
            <div className="sx-mono text-[30px] font-semibold leading-none" style={{ color: NUM_COLOR[r.dir] }}>{r.n}</div>
            <div className="mt-1 text-[12px]">{r.label}</div>
            <div className="h-[13px] text-[10.5px] text-[var(--sx-ink-muted)]">{r.sub}</div>
          </div>
        ))}
      </div>
      <Honesty edges={Object.values(edges)} />
      {truncated && <p className="text-[11px] text-[var(--sx-warn-text)]">Showing the nearest items only: more were found. Fewer hops or one direction shows the rest.</p>}
      {result && <FollowUps items={result.followUps} title="Ask next" />}
    </div>
  );
}

/** The confidence honesty meter, flat: solid = certain, hatched = inferred, dotted = unresolved. */
export function Honesty({ edges }: { edges: Pick<GraphEdge, "confidence">[] }) {
  const h = honesty(edges);
  const W = 210;
  const c = h.share.certain * W, i = h.share.inferred * W, u = h.share.unresolved * W;
  return (
    <div className="flex items-center gap-2.5 text-[11px] text-[var(--sx-ink-muted)]"
      title={`${h.certain} certain, ${h.inferred} inferred, ${h.unresolved} unresolved. Certain: read directly from code. Inferred: deduced. Unresolved: the target couldn't be worked out.`}>
      <svg width={W + 2} height={10} role="img" aria-label={`${h.certain} certain, ${h.inferred} inferred, ${h.unresolved} unresolved links`}>
        <defs>
          <pattern id="sx-hatch" width="7" height="10" patternUnits="userSpaceOnUse"><rect width="4" height="10" style={{ fill: "var(--sx-ink)" }} /></pattern>
          <pattern id="sx-dots" width="4" height="10" patternUnits="userSpaceOnUse"><rect width="1.5" height="10" style={{ fill: "var(--sx-ink)" }} /></pattern>
        </defs>
        <rect x={0.5} y={0.5} width={W + 1} height={9} style={{ fill: "none", stroke: "var(--sx-ink)" }} />
        <rect x={1} y={1} width={c} height={8} style={{ fill: "var(--sx-ink)" }} />
        <rect x={1 + c} y={1} width={i} height={8} style={{ fill: "url(#sx-hatch)" }} />
        <rect x={1 + c + i} y={1} width={u} height={8} style={{ fill: "url(#sx-dots)" }} />
      </svg>
      <span>{h.total ? <><b className="text-[var(--sx-ink)]">{h.pct}%</b> of edges in this view are certain</> : "No links in this view yet"}</span>
    </div>
  );
}

function Unresolved() {
  const unresolved = useImpact((s) => s.unresolved);
  const verified = useImpact((s) => s.verified);
  const edges = useImpact((s) => s.edges);
  const nodes = useImpact((s) => s.nodes);
  const status = useImpact((s) => s.status);
  const letters = unresolvedLetters(unresolved, edges);
  return (
    <div className="flex w-[372px] shrink-0 flex-col gap-2 overflow-y-auto overflow-x-hidden px-5 py-2.5">
      <p className="sx-label" style={{ color: "var(--sx-ink)" }}>What we could not resolve</p>
      {unresolved.length === 0 && <p className="text-[12px] text-[var(--sx-ink-muted)]">Every call in this view was resolved.</p>}
      {unresolved.map((u) => {
        const target = edges[u.edgeId]?.target;
        const reason = target && typeof nodes[target]?.props.reason === "string" ? (nodes[target]!.props.reason as string) : "Target chosen at run time.";
        return (
          <div key={u.edgeId} className="flex flex-col gap-1.5">
          <button type="button" onClick={() => target && useGraph.getState().select(target)}
            className="flex items-center gap-2.5 border border-[var(--sx-ink)] bg-[var(--sx-flag-tint)] px-2.5 py-1.5 text-left hover:bg-[var(--sx-surface-alt)]">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden className="shrink-0">
              <polygon points="9,1 17,9 9,17 1,9" style={{ fill: "var(--sx-flag)", stroke: "var(--sx-ink)", strokeWidth: 1.2 }} />
              <text x="9" y="12.2" textAnchor="middle" style={{ fill: "var(--sx-flag-ink)", fontFamily: "var(--sx-mono)", fontSize: 9, fontWeight: 700 }}>{target ? letters[target] ?? "?" : "?"}</text>
            </svg>
            <span className="min-w-0 flex-1">
              <span className="sx-mono block truncate text-[12px] font-semibold">{u.from} · {u.hint}</span>
              <span className="block text-[10.5px] text-[var(--sx-ink-muted)]">{reason} Evidence {u.evidence}</span>
            </span>
          </button>
          {status === "done" && target && <VerifyCall call={u} unknownId={target} candidates={candidates(nodes[target])} />}
          </div>
        );
      })}
      <VerifiedCalls calls={verified} />
    </div>
  );
}

function Progress() {
  const status = useImpact((s) => s.status);
  const hop = useImpact((s) => s.hop);
  const of = useImpact((s) => s.of);
  const cancel = useImpact((s) => s.cancel);
  const update = useImpact((s) => s.update);
  if (status === "running")
    return (
      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[12px]" role="status" aria-live="polite">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> {hop === 0 ? "Starting…" : `Hop ${Math.min(hop + 1, of)} of ${of}…`}
        <button type="button" className="sx-btn h-6" onClick={cancel}><CircleStop className="h-3.5 w-3.5" aria-hidden /> Cancel</button>
      </span>
    );
  if (status === "cancelled")
    return (
      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[12px] text-[var(--sx-warn-text)]" role="status">
        Stopped after hop {hop} of {of}.
        <button type="button" className="sx-btn h-6" onClick={() => update({})}><RotateCw className="h-3.5 w-3.5" aria-hidden /> Run again</button>
      </span>
    );
  return null;
}

function Failed() {
  const error = useImpact((s) => s.error);
  const update = useImpact((s) => s.update);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-[var(--sx-downstream)]">{error}</p>
      <button type="button" className="sx-btn" onClick={() => update({})}><RotateCw className="h-4 w-4" aria-hidden /> Try again</button>
    </div>
  );
}
