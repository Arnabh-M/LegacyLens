import { useAsk } from "../../store/ask";
import { useFlash } from "../../store/flash";
import { useGraph } from "../../store/graph";
import { useImpact } from "../../store/impact";

export type Where = "impact" | "answer" | "graph" | "bring";

/** Which map should show an evidence chip's nodes (pure, unit-tested). The map on screen wins:
 * the impact map, then the answer map, then the exploration map; nodes not on the exploration
 * map are brought onto it first. */
export function whereToShow(ids: string[], open: { impact: boolean; answer: boolean },
  onGraph: (id: string) => boolean): Where {
  if (open.impact) return "impact";
  if (open.answer) return "answer";
  return ids.every(onGraph) ? "graph" : "bring";
}

/** Highlight an evidence chip's nodes: zoom the map on screen to them and make them glow.
 * Selection is left alone, so the explanation stays in the side panel. */
export async function highlight(ids: string[], bring?: (ids: string[]) => Promise<void>) {
  if (!ids.length) return;
  const where = whereToShow(ids,
    { impact: useImpact.getState().params !== null, answer: useAsk.getState().answer !== null },
    (id) => Boolean(useGraph.getState().view.nodes[id]));
  if (where === "impact") useImpact.getState().focusOn(ids);
  else if (where === "answer") useAsk.getState().focusOn(ids);
  else {
    if (where === "bring" && bring) await bring(ids);
    useGraph.getState().focusOn(ids.filter((id) => useGraph.getState().view.nodes[id]));
  }
  useFlash.getState().flashOn(ids);
}
