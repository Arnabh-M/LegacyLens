import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import type { NodeLabel } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useImpact } from "../../store/impact";
import { useUi } from "../../store/ui";

/** Labels the backend can trace from (app/impact/traversal.py DOWN/UP, plus field mode). */
export const TRACEABLE: ReadonlySet<NodeLabel> = new Set<NodeLabel>([
  "Program", "Paragraph", "Copybook", "Field", "Table", "Column", "BusinessRule", "Job", "Transaction", "Module",
]);

/** One click: open the impact map for `id` (field mode for a data item). */
export async function startImpact(id: string): Promise<void> {
  const known = useImpact.getState().nodes[id] ?? useGraph.getState().view.nodes[id];
  let node = known ? { id, label: known.label, name: known.name } : null;
  if (!node) {
    try {
      const d = await api.node(id);
      node = { id, label: d.node.label, name: d.node.name };
    } catch (err) {
      useUi.getState().toast(errorText(err), "error");
      return;
    }
  }
  if (!TRACEABLE.has(node.label)) {
    useUi.getState().toast(node.label === "Unknown"
      ? "This call's target couldn't be worked out, so there is nothing to trace from it."
      : "Impact works on programs, data items, copybooks, tables, rules, jobs and screen actions. Open this area and pick one.");
    return;
  }
  useImpact.getState().start(node);
}
