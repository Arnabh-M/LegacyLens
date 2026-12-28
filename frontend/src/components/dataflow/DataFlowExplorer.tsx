import { ArrowLeft, Loader2, RotateCcw } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import { errorText } from "../../api/client";
import { useImpact } from "../../store/impact";
import { useLens } from "../../store/lens";
import type { GraphActions } from "../graph/useGraphActions";
import { useDfSummary, useDfTrace } from "./api";
import { Inspector } from "./Inspector";
import { layoutTrace } from "./layout";
import { lineLabel, statsLine, TIP } from "./model";
import { RouteMap } from "./RouteMap";
import { useDataFlow } from "./store";
import { SymbolSearch } from "./SymbolSearch";
import type { DfDirection, DfTrace } from "./types";

const DIRECTIONS: [DfDirection, string][] = [["up", "Where it comes from"], ["down", "Where it goes"], ["both", "Both"]];

/**
 * Data Flow Explorer: how a value moves through the COBOL source, without running it. One focused
 * canvas (the route) and one side column (paths, then evidence). Reads only /api/data-flow/*.
 */
export function DataFlowExplorer({ actions }: { actions: GraphActions }) {
  const summary = useDfSummary();
  const rootId = useDataFlow((s) => s.rootId);
  const available = summary.data?.available === true;

  const showOnMap = (uid: string) => {
    if (!uid) return;
    useDataFlow.getState().setOpen(false);
    if (useImpact.getState().params) useImpact.getState().exit();
    if (useLens.getState().lens !== "graph") useLens.getState().setLens("graph");
    void actions.reveal(uid);
  };

  let body: ReactNode;
  if (summary.isLoading) body = <Centered><Status>Checking the data-flow analysis…</Status></Centered>;
  else if (summary.isError) {
    body = (
      <Centered>
        <p className="text-[13px]">{errorText(summary.error)}</p>
        <button type="button" className="sx-btn mt-3" onClick={() => void summary.refetch()}>Retry</button>
      </Centered>
    );
  } else if (!available) {
    body = (
      <Centered>
        <p className="text-[14px] font-semibold">Data-flow analysis isn't available for this dataset.</p>
        <p className="mt-1 text-[12.5px] text-[var(--sx-ink-muted)]">The rest of LegacyLens works as usual.</p>
      </Centered>
    );
  } else if (!rootId) body = <EmptyState stats={statsLine(summary.data)} />;
  else body = <Traced rootId={rootId} onShowOnMap={showOnMap} />;

  return (
    <div id="lens-dataflow" role="tabpanel" aria-label="Data Flow Explorer" className="sx-in-fade absolute inset-0 z-[15] flex flex-col bg-[var(--sx-paper)]">
      {body}
    </div>
  );
}

function BackToGraph() {
  return (
    <button type="button" className="sx-link inline-flex shrink-0 items-center gap-1" onClick={() => useDataFlow.getState().setOpen(false)}>
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to graph
    </button>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="sx-paper relative flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center">
      <div className="absolute left-4 top-3"><BackToGraph /></div>
      {children}
    </div>
  );
}

function Status({ children }: { children: ReactNode }) {
  return (
    <p className="inline-flex items-center gap-2 text-[12.5px] text-[var(--sx-ink-muted)]" role="status">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> {children}
    </p>
  );
}

function EmptyState({ stats }: { stats: string | null }) {
  const traceSymbol = useDataFlow((s) => s.traceSymbol);
  return (
    <div className="sx-paper relative flex min-h-0 flex-1 flex-col items-center px-6 pt-[12vh]">
      <div className="absolute left-4 top-3"><BackToGraph /></div>
      <div className="w-full max-w-[560px] border-[1.5px] border-l-[4px] border-[var(--sx-ink)] border-l-[var(--sx-brand)] bg-[var(--sx-surface)] p-6">
        <p className="sx-label">Static analysis</p>
        <h2 className="mt-1 text-[20px] font-semibold tracking-tight">Data Flow Explorer</h2>
        <p className="mt-1 text-[13px] text-[var(--sx-ink-muted)]">Trace how values move through COBOL source, without running it.</p>
        <div className="mt-4"><SymbolSearch wide autoFocus onPick={(v) => traceSymbol(v.id)} /></div>
        {stats && <p className="sx-mono mt-3 text-[11px] text-[var(--sx-ink-muted)]">{stats}</p>}
      </div>
    </div>
  );
}

function Toolbar({ trace }: { trace: DfTrace | undefined }) {
  const direction = useDataFlow((s) => s.direction);
  const depth = useDataFlow((s) => s.depth);
  const [changing, setChanging] = useState(false);
  const root = trace?.root;
  const s = useDataFlow.getState();
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--sx-hairline)] bg-[var(--sx-surface)] px-4 py-2">
      <BackToGraph />
      <span className="h-5 w-px bg-[var(--sx-hairline)]" aria-hidden />
      {changing ? (
        <SymbolSearch autoFocus onPick={(v) => { setChanging(false); s.traceSymbol(v.id); }} onCancel={() => setChanging(false)} />
      ) : (
        <span className="flex min-w-0 items-center gap-2">
          <span className="sx-label">Variable</span>
          <span className="sx-mono truncate text-[13px] font-semibold">{root?.name ?? trace?.choices[0]?.name ?? "…"}</span>
          {root && <span className="sx-mono shrink-0 text-[11.5px] text-[var(--sx-ink-muted)]">{root.program}</span>}
          <button type="button" className="sx-link" onClick={() => setChanging(true)}>Change variable</button>
        </span>
      )}
      <span className="ml-auto flex flex-wrap items-center gap-3">
        <span role="radiogroup" aria-label="Direction" className="sx-seg" data-brand>
          {DIRECTIONS.map(([d, label]) => (
            <button key={d} type="button" role="radio" aria-checked={direction === d} onClick={() => s.setDirection(d)}>{label}</button>
          ))}
        </span>
        <span className="flex items-center gap-1.5">
          <span className="sx-label" id="df-depth">Depth</span>
          <span role="radiogroup" aria-labelledby="df-depth" className="sx-seg">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" role="radio" aria-checked={depth === n} className="!px-2.5" onClick={() => s.setDepth(n)}>{n}</button>
            ))}
          </span>
        </span>
        <button type="button" className="sx-btn" onClick={() => s.reset()} title="Clear the trace and start again">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset
        </button>
      </span>
    </div>
  );
}

function Traced({ rootId, onShowOnMap }: { rootId: string; onShowOnMap: (uid: string) => void }) {
  const direction = useDataFlow((s) => s.direction);
  const depth = useDataFlow((s) => s.depth);
  const fromField = useDataFlow((s) => s.fromField);
  const pick = useDataFlow((s) => s.pick);
  const path = useDataFlow((s) => s.path);
  const q = useDfTrace(rootId, direction, depth, true);
  const trace = q.data;
  const layout = useMemo(() => (trace?.root && trace.edges.length ? layoutTrace(trace) : null), [trace]);
  const lit = useMemo(() => (trace && path !== null && trace.paths[path] ? new Set(trace.paths[path]!.edges) : null), [trace, path]);

  let canvas: ReactNode;
  if (q.isLoading) canvas = <div className="flex flex-1 items-center justify-center"><Status>Tracing…</Status></div>;
  else if (q.isError || !trace) {
    canvas = (
      <div className="flex flex-1 flex-col items-center justify-center gap-3">
        <p className="text-[13px]">{errorText(q.error)}</p>
        <button type="button" className="sx-btn" onClick={() => void q.refetch()}>Retry</button>
      </div>
    );
  } else if (!trace.available) {
    canvas = <Message title="Data-flow analysis isn't available for this dataset." />;
  } else if (trace.status === "ambiguous") {
    canvas = <Choices trace={trace} />;
  } else if (!trace.root) {
    canvas = <Message title={fromField ? "No supported data flow for this field." : "No supported data flow for this variable."}
      note="Pick another variable with Change variable." />;
  } else if (!layout) {
    canvas = <Message title={`No lineage found for ${trace.root.name} within ${depth} step${depth === 1 ? "" : "s"}.`}
      note={trace.root.traceable ? "Try the other direction, or a greater depth." : "The analysis found no supported statement that reads or writes it."} />;
  } else {
    canvas = (
      <div className="relative min-w-0 flex-1">
        <RouteMap trace={trace} layout={layout} pick={pick} lit={lit} onPick={(p) => useDataFlow.getState().setPick(p)} />
        <CanvasNotes trace={trace} />
      </div>
    );
  }

  return (
    <>
      <Toolbar trace={trace} />
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col">{canvas}</div>
        {trace?.root && layout && (
          <div className="w-[340px] shrink-0 border-l-[1.5px] border-[var(--sx-ink)]">
            <Inspector trace={trace} onShowOnMap={onShowOnMap} />
          </div>
        )}
      </div>
    </>
  );
}

function Message({ title, note }: { title: string; note?: string }) {
  return (
    <div className="sx-paper flex flex-1 flex-col items-center justify-center p-6 text-center">
      <p className="text-[14px] font-semibold">{title}</p>
      {note && <p className="mt-1 text-[12.5px] text-[var(--sx-ink-muted)]">{note}</p>}
    </div>
  );
}

/** One line for what the drawing can't show: truncation, where analysis stopped, the line key. */
function CanvasNotes({ trace }: { trace: DfTrace }) {
  const n = trace.summary.edges ?? trace.edges.length;
  return (
    <>
      {trace.truncated && (
        <p className="absolute left-3 top-3 z-10 border border-[var(--sx-ink)] bg-[var(--sx-surface)] px-2.5 py-1.5 text-[12px]" role="status">
          Showing {n} link{n === 1 ? "" : "s"} of more. Reduce depth or pick a narrower variable.
        </p>
      )}
      <p className="pointer-events-auto absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 border border-[var(--sx-hairline)] bg-[var(--sx-surface)] px-2.5 py-1 text-[11px] text-[var(--sx-ink-muted)]">
        <span className="inline-flex items-center gap-1.5" title={TIP.direct}>
          <svg width="22" height="6" aria-hidden><line x1="1" y1="3" x2="21" y2="3" style={{ stroke: "var(--sx-ink)", strokeWidth: 1.5 }} /></svg> direct
        </span>
        <span className="inline-flex items-center gap-1.5" title={TIP.partial}>
          <svg width="22" height="6" aria-hidden><line x1="1" y1="3" x2="21" y2="3" style={{ stroke: "var(--sx-ink)", strokeWidth: 1.5, strokeDasharray: "5 3" }} /></svg> partial
        </span>
        {trace.findings.length > 0 && <span title="Possible truncation: open the line for capacities">⚠ possible truncation</span>}
        {trace.boundaries.length > 0 && (
          <span title={TIP.boundary}>
            <span className="sx-mono mr-1 inline-flex h-3.5 w-3.5 items-center justify-center border border-[var(--sx-ink-muted)] text-[9px]" aria-hidden>?</span>
            {trace.boundaries.length} stop point{trace.boundaries.length === 1 ? "" : "s"}
          </span>
        )}
        <span className="text-[var(--sx-ink-muted)]">· click a line for the COBOL statement</span>
      </p>
    </>
  );
}

/** A field (or name) declared in several programs: list them all, never pick one for the user. */
function Choices({ trace }: { trace: DfTrace }) {
  const traceSymbol = useDataFlow((s) => s.traceSymbol);
  const first = trace.choices[0];
  const more = (trace.summary.choices ?? trace.choices.length) - trace.choices.length;
  return (
    <div className="sx-paper flex flex-1 flex-col items-center overflow-y-auto px-6 pt-[8vh]">
      <div className="w-full max-w-[560px] border-[1.5px] border-[var(--sx-ink)] bg-[var(--sx-surface)] p-5">
        <p className="sx-label">Pick a program</p>
        <p className="mt-1 text-[13.5px] font-semibold">
          <span className="sx-mono">{first?.name ?? "This field"}</span> is used in {trace.summary.choices ?? trace.choices.length} places. Which one do you want to trace?
        </p>
        <ul className="mt-3 grid gap-1" aria-label="Programs that declare it">
          {trace.choices.map((v) => (
            <li key={v.id}>
              <button type="button" onClick={() => traceSymbol(v.id)}
                className="flex w-full items-baseline gap-2 border border-[var(--sx-hairline)] px-3 py-2 text-left hover:border-[var(--sx-ink)] hover:bg-[var(--sx-surface-alt)]">
                <span className="sx-mono text-[12.5px] font-semibold">{v.program}</span>
                <span className="sx-mono text-[11.5px] text-[var(--sx-ink-muted)]">{v.name} · {v.storage} · {lineLabel(v.declaration)}</span>
                {!v.traceable && <span className="ml-auto text-[10.5px] text-[var(--sx-ink-muted)]">no flows found</span>}
              </button>
            </li>
          ))}
        </ul>
        {more > 0 && <p className="mt-2 text-[11.5px] text-[var(--sx-ink-muted)]">And {more} more. Use Change variable with a program filter to narrow it.</p>}
      </div>
    </div>
  );
}
