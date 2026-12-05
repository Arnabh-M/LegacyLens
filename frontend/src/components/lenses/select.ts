import { useAsk } from "../../store/ask";
import { useGraph } from "../../store/graph";
import { useImpact } from "../../store/impact";
import { useLens } from "../../store/lens";

/** Zoom the map that is showing (impact, answer or exploration) to these nodes. */
export function focusActiveMap(ids: string[]): void {
  if (useImpact.getState().params) useImpact.getState().focusOn(ids);
  else if (useAsk.getState().answer) useAsk.getState().focusOn(ids);
  else useGraph.getState().focusOn(ids.filter((id) => useGraph.getState().view.nodes[id]));
}

/** Selection is shared by every lens: the side panel follows it (D-058). */
export function selectEverywhere(id: string): void {
  useGraph.getState().select(id);
}

/** Select an item and go back to the map, zoomed to it. */
export function showOnMap(id: string): void {
  selectEverywhere(id);
  useLens.getState().setLens("graph");
  focusActiveMap([id]);
}
