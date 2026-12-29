import { ChevronDown, GitPullRequest, Loader2, PanelRightOpen, SlidersHorizontal, Sparkles, Waypoints, X } from "lucide-react";
import { useMemo, useState } from "react";

import { useAsk } from "../../../store/ask";
import { useGraph } from "../../../store/graph";
import { isFieldMode, useImpact } from "../../../store/impact";
import { useLens, type LensId } from "../../../store/lens";
import { useSession } from "../../../store/session";
import { useUiLayout } from "../../../store/uiLayout";
import { displayName } from "../../../theme/labels";
import { isCardDemoGraph } from "../../ask/askExamples";
import { NODE_CAP, ancestors } from "../../graph/model";
import { SchematicMap } from "../../graph/schematic/SchematicMap";
import { startImpact } from "../../impact/start";
import { resolveSampleFieldId } from "../../lenses/sampleField";
import { usePrDialog } from "../../pr/pr";
import { HOME } from "../../role/home";
import { useDfAvailable } from "../../dataflow/api";
import { DATA_FLOW_UI, defaultDfMode, useDataFlow, type DfMode } from "../../dataflow/store";
import { useMenu } from "./SxTopBar";

const DF_MODE_TIPS: Record<DfMode, string> = {
  lineage: "Graph-level links across fields, programs, and data stores",
  trace: "Statement-level static flow inside COBOL source",
};

const PRIMARY_TABS: { id: LensId; label: string; key: string }[] = [
  { id: "graph", label: "Architecture", key: "1" },
  { id: "lineage", label: "Data Flow", key: "4" },
  { id: "table", label: "List", key: "2" },
];

const MORE_TABS: { id: LensId; label: string; short: string; key: string }[] = [
  { id: "matrix", label: "Dependency Matrix", short: "Matrix", key: "3" },
  { id: "cards", label: "Knowledge Cards", short: "Cards", key: "5" },
];

/** Plain-English 3-tab switcher (Architecture · Data Flow · List + More ▾) and clean breadcrumbs. */
export function SxLensBar() {
  const lens = useLens((s) => s.lens);
  const setLens = useLens((s) => s.setLens);
  const role = useSession((s) => s.role) ?? "architect";
  const showHints = useUiLayout((s) => s.showShortcutHints);
  const suggested = HOME[role].lens === "graph" ? HOME[role].suggested : null;
  useDfAvailable(); // warm the static analysis availability check once per database
  const dfModePick = useDataFlow((s) => s.mode);
  const dfMode = dfModePick ?? defaultDfMode(role);
  const { open, setOpen, ref } = useMenu();
  const activeMore = MORE_TABS.find((t) => t.id === lens);

  return (
    <div className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-[var(--sx-line-subtle)] bg-[var(--sx-surface)] px-5" data-tour="lenses">
      <div className="flex h-full min-w-0 items-center gap-3">
        <div role="tablist" aria-label="Views" className="flex h-full items-end gap-1">
          {PRIMARY_TABS.map(({ id, label, key }) => {
            const on = id === lens;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls={on && id !== "graph" ? `lens-${id}` : undefined}
                title={`${label} (${key})${id === suggested ? " · suggested for your role" : ""}`}
                onClick={() => setLens(id)}
                className={`border-b-2 px-3 pb-2.5 pt-2 text-[13px] transition-colors ${
                  on
                    ? "border-[var(--sx-brand)] font-semibold text-[var(--sx-ink)]"
                    : "border-transparent font-medium text-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]"
                }`}
              >
                {label}
                {id === suggested && !on ? <span className="sx-mono ml-1 text-[11px]" aria-label="suggested for your role">·</span> : null}
              </button>
            );
          })}
          <div ref={ref} className="relative">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
              className={`inline-flex items-center gap-1 border-b-2 px-3 pb-2.5 pt-2 text-[13px] transition-colors ${
                activeMore
                  ? "border-[var(--sx-brand)] font-semibold text-[var(--sx-ink)]"
                  : "border-transparent font-medium text-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]"
              }`}
            >
              <span>{activeMore ? activeMore.short : "More"}</span>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden />
            </button>
            {open && (
              <div role="menu" aria-label="More views" className="sx-menu left-0 top-10 w-52">
                {MORE_TABS.map((t) => {
                  const on = t.id === lens;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={on}
                      onClick={() => { setLens(t.id); setOpen(false); }}
                      className={on ? "bg-[var(--sx-surface-alt)] font-semibold" : undefined}
                    >
                      <span className="flex-1">{t.label}</span>
                      {showHints && <kbd className="sx-mono text-[11px] text-[var(--sx-ink-muted)]">{t.key}</kbd>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
        {lens === "lineage" && DATA_FLOW_UI && (
          <>
            <span className="h-5 w-px shrink-0 bg-[var(--sx-line-subtle)]" aria-hidden />
            <div role="tablist" aria-label="Data Flow mode" className="sx-seg shrink-0" data-brand>
              <button
                type="button"
                role="tab"
                aria-selected={dfMode === "lineage"}
                aria-pressed={dfMode === "lineage"}
                title={DF_MODE_TIPS.lineage}
                onClick={() => useDataFlow.getState().setMode("lineage")}
                className="whitespace-nowrap !py-1 text-[12px]"
              >
                System Lineage
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={dfMode === "trace"}
                aria-pressed={dfMode === "trace"}
                title={DF_MODE_TIPS.trace}
                onClick={() => useDataFlow.getState().setMode("trace")}
                className="whitespace-nowrap !py-1 text-[12px]"
              >
                Variable Trace
              </button>
            </div>
          </>
        )}
      </div>
      <div className="self-end">
        <Crumbs />
      </div>
    </div>
  );
}

/** Quiet breadcrumb trail with node budget moved into tooltip. */
function Crumbs() {
  const view = useGraph((s) => s.view);
  const selected = useGraph((s) => s.selected);
  const role = useSession((s) => s.role) ?? "architect";
  const count = Object.keys(view.nodes).length;
  const trail = selected && view.nodes[selected] ? [...ancestors(view, selected).reverse(), selected] : [];
  const go = (id: string | null) => {
    useGraph.getState().select(id);
    useGraph.getState().focusOn(id ? [id] : []);
  };
  return (
    <nav
      aria-label="Breadcrumb"
      title={`${count} / ${NODE_CAP} nodes loaded on map`}
      className="sx-mono flex min-w-0 items-center gap-1 pb-2.5 text-[11.5px] text-[var(--sx-ink-muted)]"
    >
      <button type="button" className="hover:text-[var(--sx-ink)]" onClick={() => go(null)}>System</button>
      {trail.map((id, i) => {
        const n = view.nodes[id];
        if (!n) return null;
        const last = i === trail.length - 1;
        return (
          <span key={id} className="flex min-w-0 items-center gap-1">
            <span aria-hidden>›</span>
            <button type="button" aria-current={last ? "page" : undefined} onClick={() => go(id)}
              className={`truncate hover:text-[var(--sx-ink)] ${last ? "font-semibold text-[var(--sx-ink)]" : ""}`}>{displayName(n.label, n.name, role)}</button>
          </span>
        );
      })}
    </nav>
  );
}

/** First-time user Quick-Start bar: centered floating glassmorphic starters on idle Architecture view. */
export function QuickStartBar({ onDismiss }: { onDismiss: () => void }) {
  const nodes = useGraph((s) => s.view.nodes);
  const [tracing, setTracing] = useState(false);
  const cardDemo = useMemo(() => isCardDemoGraph(nodes), [nodes]);
  const sampleField = cardDemo ? "ACCT-ID" : "CUST-ACCT-NO";

  const traceFlow = async () => {
    setTracing(true);
    try {
      const id = await resolveSampleFieldId();
      if (id) {
        await startImpact(id);
        useDataFlow.getState().openLineage();
      }
    } finally {
      setTracing(false);
    }
  };

  return (
    <div
      className="sx-in-rise absolute bottom-4 left-1/2 z-20 flex max-w-[92vw] -translate-x-1/2 items-center gap-2 rounded-full border border-[var(--sx-hairline)] bg-[var(--sx-surface)]/90 px-3.5 py-1.5 shadow-xl backdrop-blur-md"
      role="region"
      aria-label="Quick start actions"
    >
      <span className="text-[11.5px] font-semibold text-[var(--sx-ink-muted)]">Try:</span>
      <button
        type="button"
        disabled={tracing}
        onClick={() => void traceFlow()}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-3 py-1 text-[12px] font-medium text-[var(--sx-ink)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-[var(--sx-brand)] active:translate-y-0 disabled:opacity-50"
      >
        {tracing ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--sx-brand-text)]" aria-hidden /> : <Waypoints className="h-3.5 w-3.5 text-[var(--sx-brand-text)]" aria-hidden />}
        <span>Trace <span className="sx-mono">{sampleField}</span> data flow</span>
      </button>
      <button
        type="button"
        onClick={() => void useAsk.getState().ask("Show the riskiest programs.")}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-3 py-1 text-[12px] font-medium text-[var(--sx-ink)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-[var(--sx-brand)] active:translate-y-0"
      >
        <Sparkles className="h-3.5 w-3.5 text-[var(--sx-brand-text)]" aria-hidden />
        <span>Find riskiest program</span>
      </button>
      <button
        type="button"
        onClick={() => usePrDialog.getState().setOpen(true)}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-3 py-1 text-[12px] font-medium text-[var(--sx-ink)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-[var(--sx-brand)] active:translate-y-0"
      >
        <GitPullRequest className="h-3.5 w-3.5 text-[var(--sx-ink-muted)]" aria-hidden />
        <span>Run PR dry-run</span>
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss quick start"
        title="Dismiss"
        className="ml-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[var(--sx-ink-muted)] hover:bg-[var(--sx-surface-alt)] hover:text-[var(--sx-ink)]"
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}

/** The impact result as a calm schematic drawing. */
export function SxImpactCanvas() {
  const nodes = useImpact((s) => s.nodes);
  const edges = useImpact((s) => s.edges);
  const params = useImpact((s) => s.params);
  const unresolved = useImpact((s) => s.unresolved);
  const focus = useImpact((s) => s.focus);
  const result = useImpact((s) => s.result);
  const truncated = useImpact((s) => s.truncated);
  const conn = useSession((s) => s.connection);
  const expect = useMemo(() => {
    if (!params) return [0];
    if (isFieldMode(params)) return [-2, -1, 0, 1, 2];
    const d = params.depth;
    const up = params.direction !== "down" ? Array.from({ length: d }, (_, i) => -(i + 1)) : [];
    const down = params.direction !== "up" ? Array.from({ length: d }, (_, i) => i + 1) : [];
    return [...up, 0, ...down];
  }, [params]);
  if (!params) return null;
  const shown = Object.keys(nodes).length;
  return (
    <div className="absolute inset-0 z-[12]">
      <SchematicMap nodes={nodes} edges={edges} startId={params.startId} unresolved={unresolved} focus={focus} expectCols={expect}
        drawing={isFieldMode(params) ? "Impact of change" : "Impact"} source={`Neo4j · ${conn?.database ?? "graph"}`}
        scope={`${isFieldMode(params) ? Math.min(params.depth, 3) : params.depth} hops · ${params.includeInferred ? "all edges" : "certain only"}`}
        capMessage={truncated && result ? `Showing ${shown} of ${result.totalAvailable}. Refine, or expand a cluster.` : truncated ? "Showing the nearest items only. Refine, or expand a cluster." : null}
        ariaLabel="Impact drawing: read left to right. What runs it and uses it on the left, the subject in the middle, where it is stored and the rules that govern it on the right. The drawer below lists everything as text."
        onDoubleTap={(n) => { if (n.label !== "Unknown") useImpact.getState().start(n); }} />
    </div>
  );
}

/** An answer as a calm schematic drawing: the subject in the middle, results in columns by distance. */
export function SxAnswerCanvas() {
  const map = useAsk((s) => s.map);
  const focus = useAsk((s) => s.focus);
  const answer = useAsk((s) => s.answer);
  const conn = useSession((s) => s.connection);
  const expect = useMemo(() => {
    const cols = new Set<number>([0]);
    for (const n of Object.values(map.nodes)) if (n.hop) cols.add(n.direction === "upstream" ? -n.hop : n.hop);
    return [...cols];
  }, [map.nodes]);
  if (!answer || !map.startId) return null;
  return (
    <div className="absolute inset-0 z-[12]">
      <SchematicMap nodes={map.nodes} edges={map.edges} startId={map.startId} unresolved={answer.unresolved} focus={focus} expectCols={expect}
        drawing="Answer" source={`Neo4j · ${conn?.database ?? "graph"}`} scope={`${answer.rows.length} result${answer.rows.length === 1 ? "" : "s"}`}
        capMessage={answer.truncated ? `Showing ${answer.rows.length} of ${answer.totalAvailable}. Refine with Edit on the question strip.` : null}
        ariaLabel="Answer drawing: the subject of your question in the middle, the results around it in columns by distance. The drawer below lists every result as text."
        onDoubleTap={(n) => { if (n.label !== "Unknown" && n.label !== "System") void startImpact(n.id); }} />
    </div>
  );
}

/** With the rail collapsed on Graph views, one compact pill opens Filters & Legend. */
export function FiltersPill({ onOpen }: { onOpen: () => void }) {
  const hiddenTypes = useUiLayout((s) => s.hiddenTypes);
  const hiddenConf = useUiLayout((s) => s.hiddenConfidence);
  const hiddenRisk = useUiLayout((s) => s.hiddenRisk);
  const activeCount = hiddenTypes.length + hiddenConf.length + hiddenRisk.length;
  return (
    <div className="absolute left-3 top-3 z-20">
      <button
        type="button"
        onClick={onOpen}
        aria-label={activeCount > 0 ? `Filters & Legend (${activeCount} hidden)` : "Filters & Legend"}
        title="Filters & Legend ["
        className="sx-btn h-8 gap-1.5 rounded-md border-[var(--sx-hairline)] bg-[var(--sx-surface)]/95 px-3 text-[12px] font-medium shadow-md hover:border-[var(--sx-ink-muted)] hover:bg-[var(--sx-surface-alt)]"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--sx-ink-muted)]" aria-hidden />
        <span>Filters &amp; Legend</span>
        {activeCount > 0 && (
          <span className="inline-flex items-center gap-1 border-l border-[var(--sx-hairline)] pl-1.5 text-[11px] font-semibold text-[var(--sx-brand-text)]">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--sx-brand)]" aria-hidden />
            <span className="sx-mono">{activeCount}</span>
          </span>
        )}
      </button>
    </div>
  );
}

/** Shown when a node is selected while the Details panel is manually collapsed. */
export function DetailsPill({ name, onOpen, className = "right-3 top-3" }: { name: string; onOpen: () => void; className?: string }) {
  return (
    <div className={`absolute z-20 ${className}`}>
      <button
        type="button"
        onClick={onOpen}
        title="Show details ]"
        aria-label={`Show details for ${name} (])`}
        className="sx-btn h-8 max-w-[260px] gap-1.5 rounded-md border-[var(--sx-hairline)] bg-[var(--sx-surface)]/95 px-3 text-[12px] font-medium shadow-md hover:border-[var(--sx-ink-muted)] hover:bg-[var(--sx-surface-alt)]"
      >
        <PanelRightOpen className="h-3.5 w-3.5 shrink-0 text-[var(--sx-brand-text)]" aria-hidden />
        <span className="truncate">Details · <span className="sx-mono">{name}</span></span>
      </button>
    </div>
  );
}
