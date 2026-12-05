import { api } from "../../api/endpoints";
import { useGraph } from "../../store/graph";
import { useLens } from "../../store/lens";
import type { Role } from "../../theme/labels";
import type { GraphActions } from "../graph/useGraphActions";
import { HOME } from "./home";

let queue: Promise<void> = Promise.resolve();

/** Go to the role's home (D-067): its lens and grouping, and the map opened to its level.
 * Only ever adds to the map (never closes what the user opened). Calls run one after another,
 * so a double call (React's dev double-effect, a quick role switch) can't race. */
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
  if (home.map === "modules") {
    const areas = Object.values(g().view.nodes).filter((n) => n.label === "Domain" && n.parent === null).map((n) => n.id);
    await actions.expandMany(areas);
  } else if (home.map === "programs") {
    // The riskiest program, through the vetted "riskiest programs" question (no free Cypher).
    const top = await api.askRun({ intent: "high_risk", params: { top: 1 } });
    const id = top.rows[0]?.id;
    if (id) await actions.reveal(id);
  }
}
