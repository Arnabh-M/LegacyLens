import { ShieldCheck } from "lucide-react";
import { useState } from "react";

import { errorText } from "../../api/client";
import { startImpact } from "../impact/start";
import { useDebounced, useDfCalls } from "./api";
import { Statement } from "./Statement";
import { callView, lineLabel } from "./model";
import { useDataFlow } from "./store";
import type { DfCall, DfSite } from "./types";

/**
 * Dynamic calls (CALL / CICS LINK / XCTL through a variable) in one program: what static analysis
 * inferred, what stays unresolved, and any expert decision, which always comes first. Collapsed by
 * default; nothing is fetched until it is opened.
 */
export function DynamicCalls({ program, onShowOnMap }: { program: string; onShowOnMap: (uid: string) => void }) {
  const [open, setOpen] = useState(false);
  const [pgm, setPgm] = useState(program);
  const q = useDfCalls(useDebounced(pgm.trim().toUpperCase(), 300), open);
  return (
    <details className="border-b border-[var(--sx-hairline)] px-4 py-3" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="sx-label cursor-pointer select-none">Dynamic calls</summary>
      {open && (
        <div className="mt-2 grid gap-2">
          <label className="flex items-center gap-2 text-[11.5px]">
            <span className="text-[var(--sx-ink-muted)]">Program</span>
            <input value={pgm} onChange={(e) => setPgm(e.target.value)} spellCheck={false} aria-label="Program for dynamic calls"
              className="df-input sx-mono h-7 min-w-0 flex-1 border border-[var(--sx-ink)] bg-[var(--sx-surface)] px-2 text-[12px] uppercase outline-none" />
          </label>
          {q.isLoading && <p className="text-[11.5px] text-[var(--sx-ink-muted)]" role="status">Loading calls…</p>}
          {q.isError && (
            <p className="text-[11.5px]">{errorText(q.error)} <button type="button" className="sx-link" onClick={() => void q.refetch()}>Retry</button></p>
          )}
          {q.data && q.data.items.length === 0 && (
            <p className="text-[11.5px] text-[var(--sx-ink-muted)]">No dynamic calls found in {pgm.toUpperCase() || "this program"}.</p>
          )}
          {q.data?.items.map((c) => <CallItem key={c.site.id} c={c} onShowOnMap={onShowOnMap} />)}
        </div>
      )}
    </details>
  );
}

function CallItem({ c, onShowOnMap }: { c: DfCall; onShowOnMap: (uid: string) => void }) {
  const [site, setSite] = useState<DfSite | null>(null);
  const v = callView(c);
  const assignments = Object.values(c.assignments).sort((a, b) => a.evidence.startLine - b.evidence.startLine);
  const toggle = (s: DfSite) => setSite((cur) => (cur?.id === s.id ? null : s));
  const lineBtn = (s: DfSite, what: string) => (
    <button key={s.id} type="button" className="sx-link sx-mono" aria-pressed={site?.id === s.id} onClick={() => toggle(s)}
      title={`Show the ${what} statement`}>{what} {lineLabel(s.evidence)}</button>
  );
  const expert = v.badge === "Expert verified";
  return (
    <article className="border border-[var(--sx-hairline)] px-2.5 py-2 text-[12px]">
      <p className="flex flex-wrap items-center gap-1.5">
        <span className="sx-tag">{c.site.operation}</span>
        <span className="sx-mono font-semibold">{c.site.program}</span>
        <span className="text-[var(--sx-ink-muted)]">→</span>
        <span className="sx-mono font-semibold">{v.target ?? "?"}</span>
        <span className={`ml-auto inline-flex items-center gap-1 border px-1.5 py-px text-[10.5px] font-semibold ${expert ? "border-[var(--sx-ink)]" : v.badge === "Inferred (static)" ? "border-dashed border-[var(--sx-ink)]" : "border-dotted border-[var(--sx-ink)]"}`}>
          {expert && <ShieldCheck className="h-3 w-3" aria-hidden />}{v.badge}
        </span>
      </p>
      <p className="mt-1 text-[11.5px] text-[var(--sx-ink-muted)]">
        through <span className="sx-mono text-[var(--sx-ink)]">{c.variable}</span>
        {c.status === "resolved" && <> · {c.method}</>}
      </p>
      {expert && v.staticTarget && (
        <p className="mt-1 text-[11.5px] text-[var(--sx-ink-muted)]">Static suggestion: <span className="sx-mono">{v.staticTarget}</span> (inferred)</p>
      )}
      {c.conflict && <p className="mt-1 text-[11.5px] font-semibold">The expert decision and the static analysis disagree.</p>}
      {c.status !== "resolved" && c.candidates.length > 0 && (
        <div className="mt-1.5">
          <p className="text-[11px] text-[var(--sx-ink-muted)]">Candidates found in the code:</p>
          <ul className="mt-0.5 grid gap-0.5">
            {c.candidates.map((k) => (
              <li key={k.value} className="flex flex-wrap items-center gap-1.5">
                <span className="sx-mono font-semibold">{k.value}</span>
                <span className="text-[10.5px] text-[var(--sx-ink-muted)]">{k.internal ? "in this system" : "not in this system"}</span>
                {k.origins.map((o) => c.assignments[o]).filter((s): s is DfSite => Boolean(s)).map((s) => lineBtn(s, "assigned"))}
              </li>
            ))}
          </ul>
        </div>
      )}
      {v.incompleteNote && <p className="mt-1 text-[11.5px] font-semibold">{v.incompleteNote}</p>}
      {c.status !== "resolved" && c.candidates.length === 0 && (
        <p className="mt-1 text-[11.5px] text-[var(--sx-ink-muted)]">No candidate target was found in the code.</p>
      )}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {c.status === "resolved" && assignments.map((s) => lineBtn(s, "assigned"))}
        {lineBtn(c.site, "called")}
      </p>
      {site && <div className="mt-2"><Statement site={site} /></div>}
      <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
        {c.unknownId && <button type="button" className="sx-link" onClick={() => onShowOnMap(c.unknownId!)}>Show on the map</button>}
        {c.status !== "resolved" && !c.expertTarget && (
          <button type="button" className="sx-link" title="Opens the impact view of the caller, where unresolved calls can be verified by an expert"
            onClick={() => { useDataFlow.getState().setOpen(false); void startImpact(`Program:${c.site.program}`); }}>
            Open in Expert Verification
          </button>
        )}
      </p>
    </article>
  );
}
