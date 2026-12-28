import { X } from "lucide-react";
import { useMemo } from "react";

import { useAsk } from "../../../store/ask";
import { useGraph } from "../../../store/graph";
import { isFieldMode, useImpact } from "../../../store/impact";
import { LENS_IDS, useLens, type LensId } from "../../../store/lens";
import { useSession } from "../../../store/session";
import { useTour } from "../../../store/tour";
import { useUiLayout } from "../../../store/uiLayout";
import { LABELS, displayName } from "../../../theme/labels";
import { NODE_CAP, ancestors } from "../../graph/model";
import { TAG } from "../../graph/schematic/nodes";
import { SchematicMap } from "../../graph/schematic/SchematicMap";
import { startImpact } from "../../impact/start";
import { HOME } from "../../role/home";
import { DatasetBadge } from "../../ui/DatasetBadge";
import { DataFlowTab } from "../../dataflow/DataFlowTab";
import { useDataFlow } from "../../dataflow/store";
import { useMenu } from "./SxTopBar";

const LENS_LABEL: Record<LensId, string> = { graph: "Graph", table: "Table", matrix: "Matrix", lineage: "Lineage", cards: "Cards" };

/** Lens tabs (underline, keys 1–5) and the breadcrumb trail, in one 44 px bar above the canvas. */
export function SxLensBar() {
  const lens = useLens((s) => s.lens);
  const setLens = useLens((s) => s.setLens);
  const role = useSession((s) => s.role) ?? "architect";
  const suggested = HOME[role].lens === "graph" ? HOME[role].suggested : null;
  const flowOpen = useDataFlow((s) => s.open);
  return (
    <div className="flex h-11 shrink-0 items-end justify-between gap-4 border-b border-[var(--sx-hairline)] bg-[var(--sx-surface)] px-5" data-tour="lenses">
      <div role="tablist" aria-label="Lenses" className="flex gap-5">
        {LENS_IDS.map((id, i) => {
          const on = id === lens && !flowOpen;
          return (
            <button key={id} type="button" role="tab" aria-selected={on} aria-controls={on && id !== "graph" ? `lens-${id}` : undefined}
              title={`${LENS_LABEL[id]} (${i + 1})${id === suggested ? " · suggested for your role" : ""}`} onClick={() => setLens(id)}
              className={`border-b-[3px] pb-2.5 text-[13px] ${on ? "border-[var(--sx-brand)] font-semibold text-[var(--sx-ink)]" : "border-transparent text-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]"}`}>
              {LENS_LABEL[id]}{id === suggested && !on ? <span className="sx-mono ml-1 text-[10px]" aria-label="suggested for your role">·</span> : null}
            </button>
          );
        })}
        <DataFlowTab />
      </div>
      <Crumbs />
    </div>
  );
}

/** System › Accounts › ACCOUNTS-CORE › ACCTUPD, each step clickable, plus the 150-item budget. */
function Crumbs() {
  const view = useGraph((s) => s.view);
  const selected = useGraph((s) => s.selected);
  const role = useSession((s) => s.role) ?? "architect";
  const dataset = useSession((s) => s.connection?.schema.dataset);
  const datasetLabel = useSession((s) => s.connection?.schema.datasetLabel);
  const count = Object.keys(view.nodes).length;
  const trail = selected && view.nodes[selected] ? [...ancestors(view, selected).reverse(), selected] : [];
  const go = (id: string | null) => {
    useGraph.getState().select(id);
    useGraph.getState().focusOn(id ? [id] : []);
  };
  return (
    <nav aria-label="Breadcrumb" className="sx-mono flex min-w-0 items-center gap-1 pb-3 text-[11px] text-[var(--sx-ink-muted)]">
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
      <span className="ml-3 shrink-0 whitespace-nowrap" title="The map never shows more than 150 items, so it stays readable">{count} / {NODE_CAP} on map</span>
      <DatasetBadge compact dataset={dataset} datasetLabel={datasetLabel} className="ml-2.5" />
    </nav>
  );
}

/** The impact result as a schematic drawing (replaces the band canvas when the flag is on). */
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

/** An answer as a schematic drawing: the subject in the middle, results in columns by distance. */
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

/** "New here?" chip: replaces the permanent Start-here card. Dismissing it is remembered. */
export function TourChip() {
  const dismissed = useUiLayout((s) => s.tourChipDismissed);
  const touring = useTour((s) => s.step !== null);
  if (dismissed || touring) return null;
  return (
    <div className="sx-tour-chip absolute bottom-3 left-3 z-20 flex items-center gap-2 border border-[var(--sx-ink)] bg-[var(--sx-surface)] py-1 pl-3 pr-1 text-[12px]">
      <span>New here?</span>
      <button type="button" className="sx-link font-semibold" onClick={() => useTour.getState().open(1)}>Take the 60-second tour</button>
      <button type="button" className="sx-icon-btn h-6 w-6" aria-label="Dismiss the tour suggestion" onClick={() => useUiLayout.getState().dismissTourChip()}><X className="h-3.5 w-3.5" /></button>
    </div>
  );
}

/** With the rail collapsed, the legend is one click away on the canvas. */
export function LegendButton() {
  const { open, setOpen, ref } = useMenu();
  return (
    <div ref={ref} className="absolute left-3 top-3 z-20">
      <button type="button" className="sx-btn h-7 bg-[var(--sx-surface)]" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>Legend</button>
      {open && (
        <div role="dialog" aria-label="Legend" className="sx-menu left-0 top-9 w-72 p-3 text-[12px]">
          <p className="sx-label">Lines: how sure we are</p>
          {([["Certain", "read in the code", undefined], ["Inferred", "deduced", "5 3"], ["Unresolved", "target unknown", "1.5 3"]] as const).map(([l, h, dash]) => (
            <p key={l} className="mt-1.5 flex items-center gap-2">
              <svg width="30" height="8" aria-hidden><line x1="1" y1="4" x2="29" y2="4" style={{ stroke: "var(--sx-ink)", strokeWidth: 1.5, strokeDasharray: dash }} /></svg>
              {l} <span className="text-[var(--sx-ink-muted)]">· {h}</span>
            </p>
          ))}
          <p className="sx-label mt-3">Colour: direction only</p>
          <p className="mt-1 flex items-center gap-2"><span className="sx-tag" data-dir="up">UP</span> what it depends on</p>
          <p className="mt-1 flex items-center gap-2"><span className="sx-tag" data-dir="down">DN</span> what it affects</p>
          <p className="sx-label mt-3">Boxes: the tag says the type</p>
          <p className="mt-1 leading-relaxed text-[var(--sx-ink-muted)]">
            {(["Domain", "Module", "Program", "Copybook", "Field", "Table", "BusinessRule", "Job", "Transaction"] as const).map((l) => `${TAG[l]} ${LABELS[l].plain.toLowerCase()}`).join(" · ")}
          </p>
          <p className="mt-2 text-[var(--sx-ink-muted)]">Risk is a number (and a bigger box), never a colour. A yellow diamond marks a call we could not resolve.</p>
        </div>
      )}
    </div>
  );
}
