import { ArrowLeft, Crosshair, Route, TriangleAlert } from "lucide-react";
import { useMemo, type ReactNode } from "react";

import { DynamicCalls } from "./DynamicCalls";
import { Statement } from "./Statement";
import { DASH, cleanReasons, edgeFindings, fileName, findingText, lineLabel, PATH_LABEL, pathNames, statusInfo, TIP } from "./model";
import { useDataFlow } from "./store";
import type { DfEdge, DfTrace, DfVariable } from "./types";

/** The explorer's one side column: paths by default; the evidence or the variable once one is picked. */
export function Inspector({ trace, onShowOnMap }: { trace: DfTrace; onShowOnMap: (uid: string) => void }) {
  const pick = useDataFlow((s) => s.pick);
  const setPick = useDataFlow((s) => s.setPick);
  const edges = useMemo(() => new Map(trace.edges.map((e) => [e.id, e])), [trace.edges]);
  const nodes = useMemo(() => new Map(trace.nodes.map((n) => [n.id, n])), [trace.nodes]);

  const edge = pick?.kind === "edge" ? edges.get(pick.id) : undefined;
  const node = pick?.kind === "node" ? nodes.get(pick.id) : undefined;
  const back = (
    <button type="button" className="sx-link inline-flex items-center gap-1" onClick={() => setPick(null)}>
      <ArrowLeft className="h-3 w-3" aria-hidden /> Paths
    </button>
  );

  return (
    <aside aria-label="Data-flow details" className="sx-in-slide flex h-full w-full flex-col overflow-y-auto bg-[var(--sx-surface)]">
      {edge ? (
        <Evidence key={edge.id} e={edge} trace={trace} nodes={nodes} back={back} onShowOnMap={onShowOnMap} />
      ) : node ? (
        <VariableCard key={node.id} v={node} root={node.id === trace.root?.id} back={back} onShowOnMap={onShowOnMap} />
      ) : (
        <>
          <Paths trace={trace} edges={edges} nodes={nodes} />
          <AnalysisDetails trace={trace} />
          {trace.root && <DynamicCalls program={trace.root.program} onShowOnMap={onShowOnMap} />}
        </>
      )}
    </aside>
  );
}

function Section({ title, children, aside }: { title: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="border-b border-[var(--sx-hairline)] px-4 py-3">
      <div className="mb-2 flex items-center gap-2">
        <h3 className="sx-label">{title}</h3>
        {aside && <span className="ml-auto">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

function Paths({ trace, edges, nodes }: { trace: DfTrace; edges: Map<string, DfEdge>; nodes: Map<string, DfVariable> }) {
  const active = useDataFlow((s) => s.path);
  const setPath = useDataFlow((s) => s.setPath);
  // Multi-step lineage first: it is what a direct edge on the drawing can't tell you.
  const order = useMemo(
    () => trace.paths.map((p, i) => ({ p, i })).sort((a, b) => b.p.edges.length - a.p.edges.length || a.i - b.i),
    [trace.paths],
  );
  return (
    <Section title={`Paths (${trace.paths.length})`}
      aside={active !== null ? <button type="button" className="sx-link" onClick={() => setPath(null)}>Clear</button> : null}>
      {trace.paths.length === 0 ? (
        <p className="text-[12px] text-[var(--sx-ink-muted)]">No lineage found within this depth.</p>
      ) : (
        <ul className="grid gap-1" aria-label="Paths from the analysis">
          {order.map(({ p, i }) => {
            const on = active === i;
            const names = pathNames(p, edges, nodes);
            return (
              <li key={i}>
                <button type="button" aria-pressed={on} onClick={() => setPath(on ? null : i)}
                  className={`w-full border px-2.5 py-1.5 text-left ${on ? "border-[var(--sx-ink)] bg-[var(--sx-surface-alt)]" : "border-[var(--sx-hairline)] hover:border-[var(--sx-ink-muted)]"}`}>
                  <span className="flex items-center gap-1.5">
                    <span className="sx-tag" data-dir={p.direction}>{p.direction === "up" ? "FROM" : "TO"}</span>
                    <span className="text-[11px] text-[var(--sx-ink-muted)]">{PATH_LABEL[p.status]}</span>
                    <span className="sx-mono ml-auto text-[10.5px] text-[var(--sx-ink-muted)]">{p.edges.length} step{p.edges.length === 1 ? "" : "s"}</span>
                  </span>
                  <span className="sx-mono mt-1 block break-words text-[11.5px] font-semibold leading-snug">{names.join(" → ")}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-[11px] leading-snug text-[var(--sx-ink-muted)]">
        Multi-step paths come from the analysis, not from joining lines: each step uses the value the previous step wrote.
      </p>
    </Section>
  );
}

function LineSample({ status }: { status: string }) {
  const info = statusInfo(status);
  return (
    <span className="inline-flex items-center gap-1.5" title={info.tip}>
      <svg width="26" height="8" aria-hidden><line x1="1" y1="4" x2="25" y2="4" style={{ stroke: "var(--sx-ink)", strokeWidth: 1.5, strokeDasharray: DASH[info.style] }} /></svg>
      <span className="text-[12px] font-semibold">{info.label}</span>
    </span>
  );
}


function Evidence({ e, trace, nodes, back, onShowOnMap }: {
  e: DfEdge; trace: DfTrace; nodes: Map<string, DfVariable>; back: ReactNode; onShowOnMap: (uid: string) => void;
}) {
  const src = nodes.get(e.source);
  const dst = nodes.get(e.target);
  const reasons = cleanReasons(e.reasons);
  const findings = edgeFindings(e, trace.findings);
  const info = statusInfo(e.status);
  return (
    <div className="sx-in-fade">
      <Section title="Evidence" aside={back}>
        <p className="sx-mono break-words text-[13px] font-semibold">
          {src?.name ?? "?"} <span className="text-[var(--sx-ink-muted)]">→</span> {dst?.name ?? "?"}
        </p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[12px]">
          <span className="sx-tag">{e.operation}</span>
          <span className="sx-mono">{e.site.program}</span>
          <LineSample status={e.status} />
        </p>
        <div className="mt-3"><Statement site={e.site} /></div>
        <p className="mt-2 text-[11.5px] leading-snug text-[var(--sx-ink-muted)]">{info.tip}</p>
      </Section>

      {findings.length > 0 && (
        <Section title={<span className="inline-flex items-center gap-1.5 text-[var(--sx-warn-text)]"><TriangleAlert className="h-3.5 w-3.5" aria-hidden /> Potential truncation</span>}>
          {findings.map((f, i) => (
            <div key={i} className="grid gap-1 text-[12px]">
              <p className="sx-mono font-semibold">{findingText(f)}</p>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-[11.5px]">
                <dt className="text-[var(--sx-ink-muted)]">From</dt><dd className="sx-mono">{f.sourceName} · {f.sourceCapacity} {f.unit}</dd>
                <dt className="text-[var(--sx-ink-muted)]">To</dt><dd className="sx-mono">{f.targetName} · {f.targetCapacity} {f.unit}</dd>
                <dt className="text-[var(--sx-ink-muted)]">Difference</dt><dd className="sx-mono">{f.sourceCapacity - f.targetCapacity} {f.unit}</dd>
                <dt className="text-[var(--sx-ink-muted)]">Line</dt><dd className="sx-mono">{lineLabel(f.site.evidence)}</dd>
              </dl>
              <p className="text-[11.5px] text-[var(--sx-ink-muted)]"><b className="text-[var(--sx-ink)]">Potential</b>: actual loss depends on the runtime value.</p>
            </div>
          ))}
        </Section>
      )}

      {reasons.length > 0 && (
        <Section title="Limits of this link">
          <ul className="grid gap-0.5 text-[11.5px] text-[var(--sx-ink-muted)]">
            {reasons.slice(0, 6).map((r) => <li key={r}>· {r}</li>)}
            {reasons.length > 6 && <li>· and {reasons.length - 6} more</li>}
          </ul>
        </Section>
      )}

      <div className="flex flex-wrap gap-2 px-4 py-3">
        <button type="button" className="sx-btn" onClick={() => onShowOnMap(e.site.program ? `Program:${e.site.program}` : "")}>
          <Crosshair className="h-3.5 w-3.5" aria-hidden /> Show {e.site.program} on the map
        </button>
      </div>
    </div>
  );
}

function VariableCard({ v, root, back, onShowOnMap }: { v: DfVariable; root: boolean; back: ReactNode; onShowOnMap: (uid: string) => void }) {
  const traceSymbol = useDataFlow((s) => s.traceSymbol);
  return (
    <div className="sx-in-fade">
      <Section title={root ? "Traced variable" : "Variable"} aside={back}>
        <p className="sx-mono break-words text-[14px] font-semibold">{v.name}</p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[12px]">
          <dt className="text-[var(--sx-ink-muted)]">Program</dt><dd className="sx-mono">{v.program}</dd>
          <dt className="text-[var(--sx-ink-muted)]">Section</dt><dd className="sx-mono">{v.storage}</dd>
          {v.pic && <><dt className="text-[var(--sx-ink-muted)]">PIC</dt><dd className="sx-mono">{v.pic}</dd></>}
          <dt className="text-[var(--sx-ink-muted)]">Declared</dt><dd className="sx-mono">{fileName(v.declaration.file)} · {lineLabel(v.declaration)}</dd>
          {v.qualified.length > 1 && <><dt className="text-[var(--sx-ink-muted)]">In</dt><dd className="sx-mono break-words">{v.qualified.slice(1).join(" › ")}</dd></>}
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          {!root && (
            <button type="button" className="sx-btn" data-tone="solid" onClick={() => traceSymbol(v.id)}>
              <Route className="h-3.5 w-3.5" aria-hidden /> Trace from here
            </button>
          )}
          {v.fieldUid && (
            <button type="button" className="sx-btn" onClick={() => onShowOnMap(v.fieldUid!)}>
              <Crosshair className="h-3.5 w-3.5" aria-hidden /> Show field on the map
            </button>
          )}
        </div>
      </Section>
    </div>
  );
}

function AnalysisDetails({ trace }: { trace: DfTrace }) {
  const stops = trace.boundaries;
  return (
    <details className="border-b border-[var(--sx-hairline)] px-4 py-3">
      <summary className="sx-label cursor-pointer select-none">Analysis details</summary>
      <div className="mt-2 grid gap-2 text-[11.5px]">
        {trace.limitations.map((l) => <p key={l} className="text-[var(--sx-ink-muted)]">{l}</p>)}
        <p className="sx-mono text-[var(--sx-ink-muted)]">
          {trace.summary.nodes ?? trace.nodes.length} variables · {trace.summary.edges ?? trace.edges.length} links · {Object.keys(trace.definitions).length} definitions
        </p>
        {stops.length > 0 && (
          <div>
            <p className="font-semibold" title={TIP.boundary}>
              <span className="sx-mono mr-1 inline-flex h-4 w-4 items-center justify-center border border-[var(--sx-ink)] text-[10px]" aria-hidden>?</span>
              Where the analysis stopped ({stops.length})
            </p>
            <p className="mt-0.5 text-[var(--sx-ink-muted)]">{TIP.boundary}</p>
            <ul className="mt-1 grid max-h-48 gap-0.5 overflow-y-auto">
              {stops.map((b) => (
                <li key={b.id} className="sx-mono truncate text-[11px]" title={b.text}>
                  {lineLabel(b.evidence)} · <span className="text-[var(--sx-ink-muted)]">{b.text}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </details>
  );
}
