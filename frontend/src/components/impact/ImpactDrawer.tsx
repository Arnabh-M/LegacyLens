import { ChevronDown, ChevronUp, CircleStop, Loader2, RotateCw, Waypoints, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { ChangeType, FieldImpactResult, ImpactDirection } from "../../api/types";
import { useGraph } from "../../store/graph";
import { isFieldMode, useImpact } from "../../store/impact";
import { useSession } from "../../store/session";
import { displayName } from "../../theme/labels";
import { FollowUps } from "../ask/FollowUps";
import { RiskBadge } from "../panel/RiskBreakdown";
import { IMPACT_EXPORTS } from "../report/exports";
import { ExportMenu } from "../report/ExportMenu";
import { HonestyMeter } from "../ui/HonestyMeter";
import { Button } from "../ui/Button";
import { Term } from "../ui/Term";
import { TypeBadge } from "../ui/TypeBadge";
import { ActionBar } from "./ActionPlan";
import { ImpactTabs } from "./ImpactTabs";

export const DRAWER_SHUT = 52;

/** Open height: about half of the work area, between 220 and 340 px, so the map keeps room. */
export const drawerHeight = (windowHeight: number) =>
  Math.round(Math.min(340, Math.max(220, (windowHeight - 100) * 0.5)));

const DIRECTIONS: { id: ImpactDirection; label: string; hint: string }[] = [
  { id: "up", label: "Upstream", hint: "What it depends on: callers, jobs, data feeders" },
  { id: "both", label: "Both", hint: "Upstream and downstream" },
  { id: "down", label: "Downstream", hint: "What it affects: programs it calls, data it writes" },
];
const CHANGES: { id: ChangeType; label: string }[] = [
  { id: "length", label: "Length change" }, { id: "type", label: "Type change" },
  { id: "rename", label: "Rename" }, { id: "delete", label: "Remove the field" },
];

/** The impact drawer (BUILD_PLAN 13.1): controls, live progress + Cancel, summary, honesty meter. */
export function ImpactDrawer({ left, right, height, open, onToggle }: {
  left: number; right: number; height: number; open: boolean; onToggle: () => void;
}) {
  const p = useImpact((s) => s.params);
  const status = useImpact((s) => s.status);
  const result = useImpact((s) => s.result);
  const update = useImpact((s) => s.update);
  const exit = useImpact((s) => s.exit);
  const role = useSession((s) => s.role) ?? "architect";
  if (!p) return null;
  const field = isFieldMode(p);
  const maxDepth = field ? 3 : 5;
  const startRisk = result?.risk;

  return (
    <section aria-label="Impact analysis" data-tour="impact" className="ll-panel ll-enter absolute bottom-4 z-20 flex flex-col overflow-hidden"
      style={{ left, right, height }}>
      <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-line px-4">
        <Waypoints className="h-4 w-4 text-accent-text" aria-hidden />
        <h2 className="flex min-w-0 shrink items-center gap-2 font-semibold">
          <span className="truncate">{field ? "What breaks if" : "Impact of"} <span className="font-mono">{displayName(p.startLabel, p.startName, role)}</span>{field ? " changes?" : ""}</span>
        </h2>
        <span className="hidden shrink-0 xl:inline-flex"><TypeBadge label={p.startLabel} showSecondary={false} /></span>
        {startRisk && (
          <button type="button" className="shrink-0" title="See why (opens the breakdown in the side panel)" onClick={() => useGraph.getState().select(p.startId)}>
            <RiskBadge score={startRisk.score} band={startRisk.band} />
          </button>
        )}
        <Progress />
        <div className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap" data-tour="impact-actions">
          <ExportMenu items={IMPACT_EXPORTS} disabled={!result || status === "running"} why={status === "running" ? "Wait for the trace to finish" : "Nothing to export yet"} />
          <Button size="sm" tone="ghost" onClick={onToggle} aria-expanded={open} aria-label={open ? "Shrink the drawer" : "Expand the drawer"}>
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </Button>
          <Button size="sm" onClick={exit}><X className="h-4 w-4" /> Back to map</Button>
        </div>
      </header>

      {open && status !== "error" && <ActionBar />}
      {open && (
        <div className="flex min-h-0 flex-1">
          <div className="flex w-[290px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-line p-4">
            {field ? (
              <ChangeControls change={p.changeType} newPic={p.newPic} pic={(result as FieldImpactResult | null)?.pic ?? null}
                onChange={(changeType) => update({ changeType })} onPic={(newPic) => update({ newPic })} />
            ) : (
              <fieldset>
                <legend className="ll-section">Direction <Term k="Direction" /></legend>
                <div role="group" className="flex rounded-[10px] border border-line bg-raised p-0.5">
                  {DIRECTIONS.map((d) => (
                    <button key={d.id} type="button" title={d.hint} aria-pressed={p.direction === d.id}
                      onClick={() => update({ direction: d.id })}
                      className={`flex-1 rounded-lg px-2 py-1 text-[13px] ${p.direction === d.id ? `bg-surface font-semibold ${d.id === "up" ? "text-info" : d.id === "down" ? "text-accent-text" : "text-ink"}` : "text-muted hover:text-ink"}`}>
                      {d.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <label className="block">
              <span className="ll-section flex justify-between">Depth <span className="font-mono normal-case">{Math.min(p.depth, maxDepth)} hop{p.depth === 1 ? "" : "s"}</span></span>
              <input type="range" min={1} max={maxDepth} step={1} value={Math.min(p.depth, maxDepth)} className="w-full accent-accent"
                onChange={(e) => update({ depth: Number(e.target.value) })} aria-valuetext={`${p.depth} hops`} />
            </label>
            <label className="flex items-start gap-2 text-[13px]">
              <input type="checkbox" className="mt-0.5 accent-accent" checked={p.includeInferred}
                onChange={(e) => update({ includeInferred: e.target.checked })} />
              <span>Include inferred links <span className="text-muted">(dashed: deduced, not read directly from code)</span></span>
            </label>
            <Summary />
          </div>
          <div className="min-w-0 flex-1">
            {status === "error" ? <Failed /> : <ImpactTabs />}
          </div>
        </div>
      )}
    </section>
  );
}

function Progress() {
  const status = useImpact((s) => s.status);
  const hop = useImpact((s) => s.hop);
  const of = useImpact((s) => s.of);
  const cancel = useImpact((s) => s.cancel);
  const update = useImpact((s) => s.update);
  const [t0, setT0] = useState(() => performance.now());
  const [ms, setMs] = useState<number | null>(null);
  useEffect(() => {
    if (status === "running") { setT0(performance.now()); setMs(null); }
    else setMs(Math.round(performance.now() - t0));
  }, [status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (status === "running")
    return (
      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[13px]" role="status" aria-live="polite">
        <Loader2 className="h-4 w-4 animate-spin text-accent-text" aria-hidden />
        {hop === 0 ? "Starting…" : `Hop ${Math.min(hop + 1, of)} of ${of}…`}
        <span className="h-1.5 w-20 overflow-hidden rounded bg-raised" aria-hidden>
          <span className="block h-full bg-accent transition-all" style={{ width: `${(hop / Math.max(of, 1)) * 100}%` }} />
        </span>
        <Button size="sm" onClick={cancel}><CircleStop className="h-4 w-4" /> Cancel</Button>
      </span>
    );
  if (status === "cancelled")
    return (
      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[13px] text-warn" role="status">
        Stopped after hop {hop} of {of}.
        <Button size="sm" onClick={() => update({})}><RotateCw className="h-4 w-4" /> Run again</Button>
      </span>
    );
  if (status === "done" && ms !== null) return <span className="shrink-0 whitespace-nowrap text-xs text-muted" role="status">done · {ms} ms</span>;
  return null;
}

function ChangeControls({ change, newPic, pic, onChange, onPic }: {
  change: ChangeType; newPic: string; pic: string | null; onChange: (c: ChangeType) => void; onPic: (p: string) => void;
}) {
  const [draft, setDraft] = useState(newPic);
  useEffect(() => setDraft(newPic), [newPic]);
  const apply = () => { if (draft.trim() !== newPic) onPic(draft.trim()); };
  return (
    <fieldset className="grid gap-2">
      <legend className="ll-section">The change</legend>
      <select className="ll-input h-9" value={change} onChange={(e) => onChange(e.target.value as ChangeType)} aria-label="Kind of change">
        {CHANGES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      {(change === "length" || change === "type") && (
        <label className="flex items-center gap-2 text-[13px]">
          <span className="whitespace-nowrap font-mono text-muted">{pic ?? "PIC"} →</span>
          <input className="ll-input h-9 min-w-0 flex-1 font-mono" placeholder="9(12)" value={draft} maxLength={30}
            onChange={(e) => setDraft(e.target.value.replace(/[^A-Za-z0-9() .,+-]/g, ""))}
            onBlur={apply} onKeyDown={(e) => { if (e.key === "Enter") apply(); }} aria-label="New PIC clause" />
        </label>
      )}
    </fieldset>
  );
}

function Summary() {
  const result = useImpact((s) => s.result);
  const edges = useImpact((s) => s.edges);
  const truncated = useImpact((s) => s.truncated);
  const status = useImpact((s) => s.status);
  const hidden = (result as FieldImpactResult | null)?.counts?.hiddenInferred ?? 0;
  return (
    <div className="grid gap-3 border-t border-line pt-3">
      <p className="ll-section">Summary <Term k="Impact" /></p>
      <p className="-mt-2 text-[13px] leading-relaxed" aria-live="polite">
        {result ? result.summary.text : status === "running" ? "Tracing…" : "No result yet."}
      </p>
      <HonestyMeter edges={Object.values(edges)} />
      {truncated && <p className="text-xs text-warn">Showing the nearest items only: more were found. Fewer hops or one direction shows the rest.</p>}
      {hidden > 0 && <p className="text-xs text-muted">{hidden} inferred link{hidden === 1 ? " is" : "s are"} hidden. Tick "Include inferred links" to see {hidden === 1 ? "it" : "them"}.</p>}
      {result && <FollowUps items={result.followUps} className="" />}
    </div>
  );
}

function Failed() {
  const error = useImpact((s) => s.error);
  const update = useImpact((s) => s.update);
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p className="text-danger">{error}</p>
      <Button size="sm" onClick={() => update({})}><RotateCw className="h-4 w-4" /> Try again</Button>
    </div>
  );
}
