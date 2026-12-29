import { Loader2 } from "lucide-react";
import { useMemo } from "react";

import type { GraphNode } from "../../api/types";
import { useAsk } from "../../store/ask";
import { useGraph, visibleEdges } from "../../store/graph";
import { useImpact } from "../../store/impact";
import type { LensId } from "../../store/lens";
import { CardsLens } from "./CardsLens";
import { LineageLens } from "./LineageLens";
import { MatrixLens } from "./MatrixLens";
import { lensResult, type LensResult } from "./result";
import { TableLens } from "./TableLens";

/** The current result, from whichever map is on screen (D-057). */
export function useLensResult(): LensResult {
  const params = useImpact((s) => s.params);
  const iNodes = useImpact((s) => s.nodes);
  const iEdges = useImpact((s) => s.edges);
  const iResult = useImpact((s) => s.result);
  const status = useImpact((s) => s.status);
  const answer = useAsk((s) => s.answer);
  const view = useGraph((s) => s.view);
  const edges = useGraph((s) => s.edges);
  const overviewEdges = useGraph((s) => s.overviewEdges);
  return useMemo(() => lensResult({
    impact: { params, nodes: iNodes, edges: iEdges, result: iResult, status },
    answer,
    map: { nodes: Object.values(view.nodes) as GraphNode[], edges: visibleEdges({ view, edges, overviewEdges }) },
  }), [params, iNodes, iEdges, iResult, status, answer, view, edges, overviewEdges]);
}

const TITLE: Record<Exclude<LensId, "graph">, string> = {
  table: "Ranked table", matrix: "Dependency matrix", lineage: "Data lineage", cards: "Knowledge cards",
};

export interface Box { left: number; right: number; top: number; bottom: number }

/** A lens other than the graph: a panel over the canvas (the maps stay mounted underneath, so
 * going back to Graph shows them exactly as they were). */
export function LensView({ lens, box, hideHeader = false }: { lens: Exclude<LensId, "graph">; box: Box; hideHeader?: boolean }) {
  const result = useLensResult();
  const key = `${result.kind}:${result.startId ?? ""}:${result.title}`; // a new result resets filters and sort
  return (
    <section aria-label={TITLE[lens]} id={hideHeader ? undefined : `lens-${lens}`} role={hideHeader ? undefined : "tabpanel"}
      className={hideHeader
        ? "flex h-full flex-col overflow-hidden bg-surface"
        : "ll-panel ll-enter absolute z-[15] flex flex-col overflow-hidden !bg-surface"}
      style={hideHeader ? undefined : { left: box.left, right: box.right, top: box.top, bottom: box.bottom }}>
      {!hideHeader && (
        <header className="flex items-baseline gap-2 border-b border-line px-4 py-2.5">
          <h2 className="font-bold">{TITLE[lens]}</h2>
          <span className="text-[13px] text-muted">· {result.title}</span>
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted">
            {result.running && <><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />still arriving ·</>}
            {result.nodes.length} items
          </span>
        </header>
      )}
      <div className="min-h-0 flex-1">
        {lens === "table" && <TableLens key={key} result={result} />}
        {lens === "matrix" && <MatrixLens key={key} result={result} />}
        {lens === "lineage" && <LineageLens key={key} result={result} />}
        {lens === "cards" && <CardsLens key={key} result={result} />}
      </div>
    </section>
  );
}
