import { useGraph } from "../../store/graph";
import { useLens } from "../../store/lens";
import type { Role } from "../../theme/labels";
import type { GraphActions } from "../graph/useGraphActions";
import { HOME } from "./home";

let queue: Promise<void> = Promise.resolve();

/** Initial workspace arrival: sets the starting lens/grouping and loads the overview map.
 * Never forcibly opens/selects a specific program (role switches only update wording/framing). */
export function applyHome(role: Role, actions: GraphActions): Promise<void> {
  queue = queue.then(() => apply(role, actions)).catch(() => undefined);
  return queue;
}

async function apply(role: Role, actions: GraphActions) {
  const home = HOME[role];
  const lens = useLens.getState();
  lens.setLens(home.lens);
  lens.setGroupBy(home.groupBy);
  lens.setMatrixModule(null);
  const g = () => useGraph.getState();
  if (Object.keys(g().view.nodes).length === 0) await actions.loadOverview();
  if (home.map === "modules" || home.map === "programs") {
    const areas = Object.values(g().view.nodes).filter((n) => n.label === "Domain" && n.parent === null).map((n) => n.id);
    await actions.expandMany(areas);
  }
}
