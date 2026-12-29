import { ArrowLeft, Loader2, RotateCcw, Search, X } from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";

import { errorText } from "../../api/client";
import { useImpact } from "../../store/impact";
import { useLens } from "../../store/lens";
import type { GraphActions } from "../graph/useGraphActions";
import { useDfProgramSymbols, useDfSummary, useDfTrace } from "./api";
import { Inspector } from "./Inspector";
import { layoutTrace } from "./layout";
import { lineLabel, statsLine, TIP } from "./model";
import { RouteMap } from "./RouteMap";
import { DATA_FLOW_UI, useDataFlow, type DfMode } from "./store";
import { SymbolSearch } from "./SymbolSearch";
import type { DfDirection, DfTrace, DfVariable } from "./types";

const DIRECTIONS: [DfDirection, string][] = [["up", "Where it comes from"], ["down", "Where it goes"], ["both", "Both"]];

const MODE_CAPTION: Record<DfMode, string> = {
  lineage: "Graph-level links across fields, programs, and data stores",
  trace: "Statement-level static flow inside COBOL source",
};

/** Shared segmented toggle bar rendered at the top of the unified Data Flow view. */
export function DataFlowModeBar({ mode, onMode }: {
  mode: DfMode;
  onMode: (m: DfMode) => void;
}) {
  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[var(--sx-hairline)] bg-[var(--sx-surface)] px-4">
      <div className="flex min-w-0 items-baseline gap-2.5">
        <span className="shrink-0 text-[13px] font-semibold text-[var(--sx-ink)]">Data Flow</span>
        <span className="hidden truncate text-[12px] text-[var(--sx-ink-muted)] sm:inline">{MODE_CAPTION[mode]}</span>
      </div>
      {DATA_FLOW_UI && (
        <div role="tablist" aria-label="Data Flow mode" className="sx-seg shrink-0" data-brand>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "lineage"}
            aria-pressed={mode === "lineage"}
            onClick={() => onMode("lineage")}
            className="whitespace-nowrap"
          >
            System Lineage
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "trace"}
            aria-pressed={mode === "trace"}
            onClick={() => onMode("trace")}
            className="whitespace-nowrap"
          >
            Variable Trace
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Variable Trace (static data-flow explorer): how a value moves through the COBOL source, without
 * running it. One focused canvas (the route) and one side column (paths, then evidence).
 */
export function DataFlowExplorer({ actions, embedded = false }: { actions: GraphActions; embedded?: boolean }) {
  const summary = useDfSummary();
  const rootId = useDataFlow((s) => s.rootId);
  const programFilter = useDataFlow((s) => s.programFilter);
  const available = summary.data?.available === true;

  const showOnMap = (uid: string) => {
    if (!uid) return;
    if (useImpact.getState().params) useImpact.getState().exit();
    if (useLens.getState().lens !== "graph") useLens.getState().setLens("graph");
    void actions.reveal(uid);
  };

  let body: ReactNode;
  if (summary.isLoading) body = <Centered embedded={embedded}><Status>Checking the data-flow analysis…</Status></Centered>;
  else if (summary.isError) {
    body = (
      <Centered embedded={embedded}>
        <p className="text-[13px]">{errorText(summary.error)}</p>
        <button type="button" className="sx-btn mt-3" onClick={() => void summary.refetch()}>Retry</button>
      </Centered>
    );
  } else if (!available) {
    body = (
      <Centered embedded={embedded}>
        <p className="text-[14px] font-semibold">Static variable trace isn&apos;t available for this dataset.</p>
        <p className="mt-1 text-[12.5px] text-[var(--sx-ink-muted)]">Switch to System Lineage to explore Fields → Programs → Data Stores.</p>
        <button type="button" className="sx-btn mt-3" data-tone="solid" onClick={() => useDataFlow.getState().setMode("lineage")}>
          Open System Lineage
        </button>
      </Centered>
    );
  } else if (rootId) body = <Traced rootId={rootId} onShowOnMap={showOnMap} embedded={embedded} />;
  else if (programFilter) body = <ProgramVariables program={programFilter} />;
  else body = <EmptyState stats={statsLine(summary.data)} embedded={embedded} />;

  if (embedded) {
    return (
      <div id="lens-dataflow" aria-label="Variable Trace" className="sx-in-fade flex h-full min-h-0 flex-col bg-[var(--sx-paper)]">
        {body}
      </div>
    );
  }

  return (
    <div id="lens-dataflow" role="tabpanel" aria-label="Variable Trace" className="sx-in-fade absolute inset-0 z-[15] flex flex-col bg-[var(--sx-paper)]">
      {body}
    </div>
  );
}

function BackToGraph() {
  return (
    <button type="button" className="sx-link inline-flex shrink-0 items-center gap-1" onClick={() => useDataFlow.getState().setOpen(false)}>
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Back to Architecture
    </button>
  );
}

function Centered({ children, embedded }: { children: ReactNode; embedded?: boolean }) {
  return (
    <div className="sx-paper relative flex min-h-0 flex-1 flex-col items-center justify-center p-6 text-center">
      {!embedded && <div className="absolute left-4 top-3"><BackToGraph /></div>}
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

function EmptyState({ stats, embedded }: { stats: string | null; embedded?: boolean }) {
  const traceSymbol = useDataFlow((s) => s.traceSymbol);
  return (
    <div className="sx-paper relative flex min-h-0 flex-1 flex-col items-center px-6 pt-[10vh]">
      {!embedded && <div className="absolute left-4 top-3"><BackToGraph /></div>}
      <div className="w-full max-w-[560px] border border-[var(--sx-hairline)] border-l-[4px] border-l-[var(--sx-brand)] bg-[var(--sx-surface)] p-6">
        <p className="sx-label">Static analysis</p>
        <h2 className="mt-1 text-[20px] font-semibold tracking-tight">Variable Trace</h2>
        <p className="mt-1 text-[13px] text-[var(--sx-ink-muted)]">Trace how values move through COBOL source, without running it.</p>
        <div className="mt-4"><SymbolSearch wide autoFocus onPick={(v) => traceSymbol(v.id)} /></div>
        {stats && <p className="sx-mono mt-3 text-[11px] text-[var(--sx-ink-muted)]">{stats}</p>}
      </div>
    </div>
  );
}

/** Browsable, grouped/sorted list of variables declared/used in a specific Program. */
function ProgramVariables({ program }: { program: string }) {
  const traceSymbol = useDataFlow((s) => s.traceSymbol);
  const clearProgramFilter = useDataFlow((s) => s.clearProgramFilter);
  const [offset, setOffset] = useState(0);
  const [loaded, setLoaded] = useState<DfVariable[]>([]);
  const [filter, setFilter] = useState("");
  const q = useDfProgramSymbols(program, offset, true);

  useEffect(() => { setOffset(0); setLoaded([]); setFilter(""); }, [program]);
  useEffect(() => {
    if (!q.data) return;
    setLoaded((prev) => {
      if (offset === 0) return q.data.items;
      const seen = new Set(prev.map((x) => x.id));
      return [...prev, ...q.data.items.filter((x) => !seen.has(x.id))];
    });
  }, [q.data, offset]);

  const total = q.data?.total ?? loaded.length;
  const groups = useMemo(() => {
    const needle = filter.trim().toUpperCase();
    const filtered = needle ? loaded.filter((v) => v.name.toUpperCase().includes(needle) || (v.pic ?? "").toUpperCase().includes(needle)) : loaded;
    const byStorage = new Map<string, DfVariable[]>();
    for (const v of filtered) {
      const key = v.storage || "OTHER";
      byStorage.set(key, [...(byStorage.get(key) ?? []), v]);
    }
    const sortedGroups = [...byStorage.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    for (const [, list] of sortedGroups) {
      list.sort((a, b) => Number(b.traceable) - Number(a.traceable) || a.name.localeCompare(b.name));
    }
    return sortedGroups;
  }, [loaded, filter]);

  const visibleCount = groups.reduce((acc, [, list]) => acc + list.length, 0);

  return (
    <div className="sx-paper flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 py-6">
      <div className="flex w-full max-w-[780px] flex-col gap-4 border border-[var(--sx-hairline)] bg-[var(--sx-surface)] p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--sx-hairline)] pb-3">
          <div>
            <p className="sx-label">Program variables</p>
            <h2 className="mt-0.5 text-[18px] font-semibold tracking-tight">
              <span className="sx-mono">{program}</span>
              <span className="ml-2 text-[13px] font-normal text-[var(--sx-ink-muted)]">
                ({total.toLocaleString("en-US")} {total === 1 ? "variable" : "variables"})
              </span>
            </h2>
            <p className="mt-0.5 text-[12.5px] text-[var(--sx-ink-muted)]">
              Pick a variable to trace where its value comes from and goes. Traceable variables are listed first.
            </p>
          </div>
          <button type="button" className="sx-btn shrink-0" onClick={clearProgramFilter}>
            <X className="h-3.5 w-3.5" aria-hidden /> Search all variables
          </button>
        </div>

        <label className="flex h-9 items-center gap-2 border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-2.5 focus-within:border-[var(--sx-brand)]">
          <Search className="h-4 w-4 shrink-0 text-[var(--sx-ink-muted)]" aria-hidden />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter variables by name or PIC…"
            aria-label={`Filter variables in ${program}`}
            className="df-input min-w-0 flex-1 bg-transparent text-[13px] text-[var(--sx-ink)] outline-none placeholder:text-[var(--sx-ink-muted)]"
          />
          {filter && (
            <button type="button" aria-label="Clear filter" className="text-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]" onClick={() => setFilter("")}>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </label>

        {q.isLoading && loaded.length === 0 && <Status>Loading variables for {program}…</Status>}
        {q.isError && (
          <div className="flex items-center gap-3 text-[13px]">
            <span>{errorText(q.error)}</span>
            <button type="button" className="sx-btn" onClick={() => void q.refetch()}>Retry</button>
          </div>
        )}
        {!q.isLoading && !q.isError && visibleCount === 0 && (
          <p className="py-4 text-center text-[13px] text-[var(--sx-ink-muted)]">
            {filter ? `No loaded variable in ${program} matches “${filter}”.` : `No variables found for ${program}.`}
          </p>
        )}

        {groups.map(([storage, list]) => (
          <section key={storage} className="grid gap-1.5">
            <div className="flex items-baseline justify-between">
              <h3 className="sx-label">{storage}</h3>
              <span className="sx-mono text-[11px] text-[var(--sx-ink-muted)]">{list.length}</span>
            </div>
            <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
              {list.map((v) => (
                <li key={v.id}>
                  <button
                    type="button"
                    onClick={() => traceSymbol(v.id)}
                    className="flex w-full items-center gap-2 border border-[var(--sx-hairline)] bg-[var(--sx-surface)] px-3 py-2 text-left transition-colors hover:border-[var(--sx-brand)] hover:bg-[var(--sx-surface-alt)]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="sx-mono block truncate text-[12.5px] font-semibold text-[var(--sx-ink)]">{v.name}</span>
                      <span className="sx-mono block truncate text-[11px] text-[var(--sx-ink-muted)]">
                        {v.pic ? `PIC ${v.pic} · ` : ""}{lineLabel(v.declaration)}
                      </span>
                    </span>
                    <span className={`shrink-0 text-[11px] font-medium ${v.traceable ? "text-[var(--sx-brand-text)]" : "text-[var(--sx-ink-muted)]"}`}>
                      {v.traceable ? "Trace →" : "No flows"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {loaded.length < total && (
          <div className="flex items-center justify-between border-t border-[var(--sx-hairline)] pt-3 text-[12px] text-[var(--sx-ink-muted)]">
            <span>Showing {loaded.length.toLocaleString("en-US")} of {total.toLocaleString("en-US")}</span>
            <button type="button" className="sx-btn" disabled={q.isFetching} onClick={() => setOffset(loaded.length)}>
              {q.isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : null}
              Load more
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function FloatingToolbar({ trace }: { trace: DfTrace | undefined }) {
  const direction = useDataFlow((s) => s.direction);
  const depth = useDataFlow((s) => s.depth);
  const programFilter = useDataFlow((s) => s.programFilter);
  const [changing, setChanging] = useState(false);
  const root = trace?.root;
  const s = useDataFlow.getState();
  return (
    <div
      role="toolbar"
      aria-label="Variable trace controls"
      className="sx-in-fade pointer-events-auto absolute left-1/2 top-3 z-20 flex max-w-[calc(100%-112px)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-2.5 gap-y-1.5 rounded-full border border-[var(--sx-hairline)] bg-[var(--sx-surface)]/85 px-3 py-1.5 shadow-lg backdrop-blur-md"
    >
      {programFilter && (
        <button
          type="button"
          className="sx-link inline-flex shrink-0 items-center gap-1 text-[11.5px]"
          onClick={() => useDataFlow.setState({ rootId: null, fromField: null, pick: null, path: null })}
        >
          <ArrowLeft className="h-3 w-3" aria-hidden /> {programFilter}
        </button>
      )}
      {changing ? (
        <SymbolSearch autoFocus onPick={(v) => { setChanging(false); s.traceSymbol(v.id); }} onCancel={() => setChanging(false)} />
      ) : (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="sx-label">Var</span>
          <span className="sx-mono max-w-[160px] truncate text-[12px] font-semibold text-[var(--sx-ink)]">
            {root?.name ?? trace?.choices[0]?.name ?? "…"}
          </span>
          {root && <span className="sx-mono hidden shrink-0 text-[11px] text-[var(--sx-ink-muted)] xl:inline">{root.program}</span>}
          <button type="button" className="sx-link text-[11.5px]" onClick={() => setChanging(true)}>Change variable</button>
        </span>
      )}
      <span className="h-4 w-px shrink-0 bg-[var(--sx-hairline)]" aria-hidden />
      <span role="radiogroup" aria-label="Direction" className="sx-seg shrink-0" data-brand>
        {DIRECTIONS.map(([d, label]) => (
          <button key={d} type="button" role="radio" aria-checked={direction === d} className="!px-2 !py-0.5 text-[11.5px] whitespace-nowrap" onClick={() => s.setDirection(d)}>{label}</button>
        ))}
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <span className="sx-label" id="df-depth">Depth</span>
        <span role="radiogroup" aria-labelledby="df-depth" className="sx-seg">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={depth === n} className="!px-2 !py-0.5 text-[11.5px]" onClick={() => s.setDepth(n)}>{n}</button>
          ))}
        </span>
      </span>
      <button type="button" className="sx-btn !h-6 !px-2 text-[11.5px]" onClick={() => s.reset()} title="Clear the trace and start again">
        <RotateCcw className="h-3 w-3" aria-hidden /> Reset
      </button>
    </div>
  );
}

function Traced({ rootId, onShowOnMap, embedded }: { rootId: string; onShowOnMap: (uid: string) => void; embedded?: boolean }) {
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
    canvas = <Message title="Static variable trace isn't available for this dataset." />;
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
        <RouteMap
          trace={trace}
          layout={layout}
          pick={pick}
          lit={lit}
          onPick={(p) => useDataFlow.getState().setPick(p)}
          onPivot={(id) => useDataFlow.getState().traceSymbol(id)}
        />
        <CanvasNotes trace={trace} />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1">
      <div className="relative flex min-w-0 flex-1 flex-col">
        {!embedded && <div className="border-b border-[var(--sx-hairline)] bg-[var(--sx-surface)] px-4 py-1.5"><BackToGraph /></div>}
        <FloatingToolbar trace={trace} />
        {canvas}
      </div>
      {trace?.root && layout && (
        <div className="w-[340px] shrink-0 border-l-[1.5px] border-[var(--sx-ink)]">
          <Inspector trace={trace} onShowOnMap={onShowOnMap} />
        </div>
      )}
    </div>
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
        <p className="absolute left-3 top-16 z-10 border border-[var(--sx-ink)] bg-[var(--sx-surface)] px-2.5 py-1.5 text-[12px]" role="status">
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
        <span className="text-[var(--sx-ink-muted)]">· double-click a variable to pivot · click a line for COBOL</span>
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
    <div className="sx-paper flex flex-1 flex-col items-center overflow-y-auto px-6 pt-20">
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
