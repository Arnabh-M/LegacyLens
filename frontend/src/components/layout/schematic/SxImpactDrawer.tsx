import { ChevronDown, ChevronUp, CircleStop, Loader2, RotateCw, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

import type { ChangeType, FieldImpactResult, ImpactDirection } from "../../../api/types";
import { useGraph } from "../../../store/graph";
import { isFieldMode, useImpact } from "../../../store/impact";
import { useSession } from "../../../store/session";
import { displayName } from "../../../theme/labels";
import { unresolvedLetters } from "../../graph/schematic/drawing";
import { candidates } from "../../impact/summary";
import { VerifiedCalls, VerifyCall } from "../../impact/VerifyCall";
import { ActionBuckets, useActionFocus } from "../../impact/ActionPlan";
import { BUCKET_COLOR, TIER_COLOR, bucketCounts } from "../../impact/actions";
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

type DrawerTab = "plan" | "blindspots";

/**
 * Zero-repetition Impact Dock:
 * - Collapsed: 1-row executive bar (~52px) with inline Change / Test / Blind Spots chips + % certain,
 *   plus Options ▾ popover, Export, Done, and Expand ▴.
 * - Expanded: 2 focused tabs (Action Plan | Blind Spots) with zero duplicated KPI walls.
 */
export function SxImpactDrawer({ collapsed, onToggle, onExpand }: {
  collapsed: boolean; onToggle: () => void; onExpand?: () => void;
}) {
  const p = useImpact((s) => s.params);
  const status = useImpact((s) => s.status);
  const result = useImpact((s) => s.result);
  const unresolved = useImpact((s) => s.unresolved);
  const exit = useImpact((s) => s.exit);
  const role = useSession((s) => s.role) ?? "architect";
  const [tab, setTab] = useState<DrawerTab>("plan");
  const [optsOpen, setOptsOpen] = useState(false);
  const optsBtnRef = useRef<HTMLButtonElement>(null);
  const optsPopRef = useRef<HTMLDivElement>(null);
  const [optsPos, setOptsPos] = useState({ right: 16, bottom: 60 });

  const expand = () => {
    if (onExpand) onExpand();
    else if (collapsed) onToggle();
  };

  useEffect(() => { setTab("plan"); setOptsOpen(false); }, [p?.startId]);

  const focus = useActionFocus((s) => s.n);
  const focusBucket = useActionFocus((s) => s.bucket);
  useEffect(() => {
    if (!focus) return;
    setTab(focusBucket === "manual_audit" ? "blindspots" : "plan");
    expand();
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!optsOpen) return;
    const close = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!optsPopRef.current?.contains(t) && !optsBtnRef.current?.contains(t)) setOptsOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOptsOpen(false); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc, true); };
  }, [optsOpen]);

  if (!p) return null;
  const field = isFieldMode(p);
  const plan = result?.actions ?? null;
  const counts = plan ? bucketCounts(plan) : null;

  const openTo = (next: DrawerTab, bucket?: "must_change" | "must_test") => {
    setTab(next);
    if (bucket) useActionFocus.getState().show(bucket);
    expand();
  };

  const toggleOpts = () => {
    if (!optsOpen && optsBtnRef.current) {
      const r = optsBtnRef.current.getBoundingClientRect();
      setOptsPos({
        right: Math.max(12, window.innerWidth - r.right),
        bottom: Math.max(16, window.innerHeight - r.top + 8),
      });
    }
    setOptsOpen((v) => !v);
  };

  return (
    <section aria-label="Impact analysis" data-tour="impact" className="flex h-full flex-col bg-[var(--sx-surface)]">
      <header
        onClick={(e) => {
          if (collapsed && !(e.target as HTMLElement).closest("button, a, [role=button]")) expand();
        }}
        className={`relative flex h-[52px] shrink-0 items-center gap-2.5 border-b border-[var(--sx-line-subtle)] px-4 ${collapsed ? "cursor-pointer hover:bg-[var(--sx-surface-alt)]/50" : ""}`}
        title={collapsed ? "Click to expand impact details (\\)" : undefined}
      >
        <span aria-hidden className="pointer-events-none absolute left-1/2 top-1 h-[3px] w-10 -translate-x-1/2 rounded-full bg-[var(--sx-hairline)]" />

        <h2 className="min-w-0 truncate text-[13px] font-semibold text-[var(--sx-ink)]">
          <span className="text-[var(--sx-ink-muted)] font-medium">Impact:</span>{" "}
          <span className="sx-mono">{displayName(p.startLabel, p.startName, role)}</span>
        </h2>

        {plan?.tier && (
          <button
            type="button"
            onClick={() => openTo("plan")}
            title={`${plan.tier.name} · ${plan.tier.approver}`}
            style={{ "--tone": TIER_COLOR[plan.tier.level] } as CSSProperties}
            className="ll-tone shrink-0 rounded-full border border-[color:var(--tone)]/45 bg-[var(--sx-surface-alt)] px-2 py-0.5 text-[11px] font-semibold hover:bg-[var(--sx-surface)]"
          >
            Tier {plan.tier.level}
          </button>
        )}

        <Progress />

        {counts && plan && (
          <div className="hidden min-w-0 items-center gap-1.5 overflow-x-auto md:flex" style={{ scrollbarWidth: "none" }}>
            <button
              type="button"
              onClick={() => openTo("plan", "must_change")}
              style={{ "--tone": counts.must_change ? BUCKET_COLOR.must_change : "var(--sx-ink-muted)" } as CSSProperties}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                counts.must_change
                  ? "border-danger/35 bg-danger/10 hover:border-danger/60"
                  : "border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] hover:border-[var(--sx-ink-muted)]"
              }`}
            >
              <span className="ll-tone sx-mono font-semibold">{counts.must_change}</span>
              <span className="text-[var(--sx-ink)]">Change</span>
            </button>
            <button
              type="button"
              onClick={() => openTo("plan", "must_test")}
              style={{ "--tone": counts.must_test ? BUCKET_COLOR.must_test : "var(--sx-ink-muted)" } as CSSProperties}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                counts.must_test
                  ? "border-warn/35 bg-warn/10 hover:border-warn/60"
                  : "border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] hover:border-[var(--sx-ink-muted)]"
              }`}
            >
              <span className="ll-tone sx-mono font-semibold">{counts.must_test}</span>
              <span className="text-[var(--sx-ink)]">Test</span>
            </button>
            <button
              type="button"
              onClick={() => openTo("blindspots")}
              style={{ "--tone": unresolved.length ? "var(--sx-flag)" : "var(--sx-ink-muted)" } as CSSProperties}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-[11.5px] font-medium transition-colors ${
                unresolved.length
                  ? "border-[var(--sx-flag)]/50 bg-[var(--sx-flag-tint)] hover:border-[var(--sx-flag)]"
                  : "border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] hover:border-[var(--sx-ink-muted)]"
              }`}
            >
              <span className="ll-tone sx-mono font-semibold">{unresolved.length}</span>
              <span className="text-[var(--sx-ink)]">Blind Spots</span>
            </button>
            {plan.totalLinks > 0 && (
              <span
                className="ml-1 hidden shrink-0 text-[11.5px] text-[var(--sx-ink-muted)] xl:inline"
                title={`${plan.certainLinks} of ${plan.totalLinks} links were read directly from code.`}
              >
                <b className="text-[var(--sx-ink)]">{plan.confidencePct}%</b> certain
              </span>
            )}
          </div>
        )}

        <span className="ml-auto flex shrink-0 items-center gap-1.5" data-tour="impact-actions">
          <button
            ref={optsBtnRef}
            type="button"
            aria-haspopup="dialog"
            aria-expanded={optsOpen}
            onClick={toggleOpts}
            className={`sx-btn h-7 ${optsOpen ? "bg-[var(--sx-surface-alt)]" : ""}`}
            title="Depth, direction & edge options"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--sx-ink-muted)]" aria-hidden />
            <span>Options</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--sx-ink-muted)]" aria-hidden />
          </button>

          <ExportMenu items={IMPACT_EXPORTS} disabled={!result || status === "running"} why={status === "running" ? "Wait for the trace to finish" : "Nothing to export yet"} />

          <button type="button" className="sx-btn h-7" onClick={exit} title="Exit impact mode">
            <X className="h-3.5 w-3.5" aria-hidden /> Done
          </button>

          <button
            type="button"
            className="sx-btn h-7"
            aria-expanded={!collapsed}
            title={collapsed ? "Expand drawer (\\)" : "Collapse drawer (\\)"}
            aria-label={collapsed ? "Expand the drawer (\\)" : "Collapse the drawer (\\)"}
            onClick={onToggle}
          >
            {collapsed ? <>Expand <ChevronUp className="h-3.5 w-3.5" aria-hidden /></> : <>Collapse <ChevronDown className="h-3.5 w-3.5" aria-hidden /></>}
          </button>
        </span>
      </header>

      {optsOpen && (
        <div
          ref={optsPopRef}
          role="dialog"
          aria-label="Impact trace options"
          style={{ right: optsPos.right, bottom: optsPos.bottom }}
          className="fixed z-50 w-72 rounded-lg border border-[var(--sx-hairline)] bg-[var(--sx-surface)] p-4 shadow-2xl"
        >
          <Reach field={field} />
        </div>
      )}

      {!collapsed && (
        <div className="flex min-h-0 flex-1 flex-col">
          <div role="tablist" aria-label="Impact details" className="flex shrink-0 items-center gap-1 border-b border-[var(--sx-line-subtle)] px-5 pt-1.5">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "plan"}
              onClick={() => setTab("plan")}
              className={`border-b-2 px-3 py-2 text-[12.5px] transition-colors ${
                tab === "plan" ? "border-[var(--sx-brand)] font-semibold text-[var(--sx-ink)]" : "border-transparent font-medium text-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]"
              }`}
            >
              Action Plan
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "blindspots"}
              onClick={() => setTab("blindspots")}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-[12.5px] transition-colors ${
                tab === "blindspots" ? "border-[var(--sx-brand)] font-semibold text-[var(--sx-ink)]" : "border-transparent font-medium text-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]"
              }`}
            >
              <span>Blind Spots</span>
              <span className={`rounded-full px-1.5 py-px font-mono text-[11px] ${unresolved.length ? "bg-warn/15 text-warn" : "bg-[var(--sx-surface-alt)] text-[var(--sx-ink-muted)]"}`}>
                {unresolved.length}
              </span>
            </button>
          </div>

          <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            {status === "error" ? (
              <Failed />
            ) : tab === "plan" ? (
              <div className="grid gap-5">
                <ActionBuckets hideEmptySafe />
                {result && result.followUps.length > 0 && <FollowUps items={result.followUps} title="Ask next" />}
              </div>
            ) : (
              <BlindSpots />
            )}
          </div>
        </div>
      )}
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
    <div className="flex flex-col gap-3">
      <Label>Trace Options</Label>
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
      <label className="flex cursor-pointer items-center gap-2 text-[12px]">
        <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--sx-brand)]" checked={p.includeInferred} onChange={(e) => update({ includeInferred: e.target.checked })} />
        <span>Include inferred links <span className="text-[var(--sx-ink-muted)]">(dashed)</span></span>
      </label>
    </div>
  );
}

/** A 1–5 tick slider rendered cleanly inside Options ▾. */
function DepthTicks({ value, max, onChange }: { value: number; max: number; onChange: (d: number) => void }) {
  const W = 220;
  const x = (d: number) => 6 + ((d - 1) / Math.max(max - 1, 1)) * (W - 12);
  return (
    <div className="relative h-5" style={{ width: W }}>
      <svg width={W} height={20} aria-hidden className="absolute inset-0">
        <line x1={6} x2={W - 6} y1={10} y2={10} style={{ stroke: "var(--sx-hairline)", strokeWidth: 3 }} />
        <line x1={6} x2={x(value)} y1={10} y2={10} style={{ stroke: "var(--sx-brand)", strokeWidth: 3 }} />
        {Array.from({ length: max }, (_, i) => <line key={i} x1={x(i + 1)} x2={x(i + 1)} y1={4} y2={16} style={{ stroke: "var(--sx-ink-muted)", strokeWidth: 1.2 }} />)}
        <rect x={x(value) - 5} y={3} width={10} height={14} rx={2} style={{ fill: "var(--sx-ink)" }} />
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
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <select aria-label="Kind of change" value={p.changeType} onChange={(e) => update({ changeType: e.target.value as ChangeType })}
        className="rounded-md border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-2.5 py-1.5 text-[12px] text-[var(--sx-ink)]">
        {CHANGES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      {(p.changeType === "length" || p.changeType === "type") && (
        <label className="flex items-center gap-2 text-[12px]">
          <span className="sx-mono whitespace-nowrap text-[var(--sx-ink-muted)]">{pic ?? "PIC"} →</span>
          <input className="sx-mono min-w-0 flex-1 rounded-md border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-2.5 py-1 text-[12px]" placeholder="9(12)" value={draft} maxLength={30}
            onChange={(e) => setDraft(e.target.value.replace(/[^A-Za-z0-9() .,+-]/g, ""))} onBlur={apply} onKeyDown={(e) => { if (e.key === "Enter") apply(); }} aria-label="New PIC clause" />
        </label>
      )}
    </div>
  );
}

function BlindSpots() {
  const unresolved = useImpact((s) => s.unresolved);
  const verified = useImpact((s) => s.verified);
  const edges = useImpact((s) => s.edges);
  const nodes = useImpact((s) => s.nodes);
  const status = useImpact((s) => s.status);
  const letters = unresolvedLetters(unresolved, edges);

  if (unresolved.length === 0 && verified.length === 0) {
    return <p className="text-[13px] text-[var(--sx-ink-muted)]">Every call in this blast radius was resolved cleanly.</p>;
  }

  return (
    <div className="grid gap-3">
      {unresolved.map((u) => {
        const target = edges[u.edgeId]?.target;
        const reason = target && typeof nodes[target]?.props.reason === "string" ? (nodes[target]!.props.reason as string) : "Target chosen at run time.";
        return (
          <div key={u.edgeId} className="flex flex-col gap-2 rounded-lg border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] p-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => target && useGraph.getState().select(target)}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left hover:opacity-85"
              >
                <svg width="20" height="20" viewBox="0 0 18 18" aria-hidden className="shrink-0">
                  <polygon points="9,1 17,9 9,17 1,9" style={{ fill: "var(--sx-flag)", stroke: "var(--sx-ink)", strokeWidth: 1.2 }} />
                  <text x="9" y="12.5" textAnchor="middle" style={{ fill: "var(--sx-flag-ink)", fontFamily: "var(--sx-mono)", fontSize: 11, fontWeight: 700 }}>{target ? letters[target] ?? "?" : "?"}</text>
                </svg>
                <span className="min-w-0 flex-1">
                  <span className="sx-mono block truncate text-[12.5px] font-semibold text-[var(--sx-ink)]">{u.from} · {u.hint}</span>
                  <span className="block text-[11.5px] text-[var(--sx-ink-muted)]">{reason} · Evidence <span className="sx-mono">{u.evidence}</span></span>
                </span>
              </button>
              {status === "done" && target && (
                <div className="shrink-0">
                  <VerifyCall call={u} unknownId={target} candidates={candidates(nodes[target])} />
                </div>
              )}
            </div>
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
        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--sx-brand-text)]" aria-hidden /> {hop === 0 ? "Starting…" : `Hop ${Math.min(hop + 1, of)} of ${of}…`}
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
