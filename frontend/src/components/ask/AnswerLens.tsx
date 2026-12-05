import { useAsk } from "../../store/ask";
import type { Insets } from "../graph/GraphLens";
import { BandCanvas } from "../impact/BandCanvas";
import { startImpact } from "../impact/start";

/** What the two sides of the answer map mean, per kind of question. */
const CAPTIONS: Record<string, { left?: string; right?: string }> = {
  who_calls: { left: "← What depends on it (nearest first)" },
  depends_on: { right: "What it depends on →" },
  field_usage: { left: "← Defined in", right: "Used by, stored in →" },
  rules_for_table: { right: "Rules, then the programs that implement them →" },
  rules_for_domain: { right: "Rules, then what they govern →" },
  programs_in_module: { right: "What it contains, riskiest first →" },
  path_between: { right: "The route, step by step →" },
  table_writers: { left: "← Programs that write it", right: "Shared tables, then their writers →" },
  orphans: { right: "Nobody calls, runs or uses these →" },
  high_risk: { right: "Riskiest first →" },
  jobs_running: { left: "← What runs it, and the calls on the way" },
};

/** The answer map: the answer's subject in the middle, the results in bands by distance.
 * The same canvas as the impact map. Double-click a result to see its full impact. */
export function AnswerLens({ insets }: { insets: Insets }) {
  const map = useAsk((s) => s.map);
  const focus = useAsk((s) => s.focus);
  const intent = useAsk((s) => s.answer?.intent ?? "");
  const nodes = Object.values(map.nodes);
  const has = (d: string) => nodes.some((n) => n.id !== map.startId && n.direction === d);
  const c = CAPTIONS[intent] ?? {};
  return (
    <BandCanvas nodes={map.nodes} edges={map.edges} layout={map.layout} focus={focus} startId={map.startId} insets={insets}
      ariaLabel="Answer map: the subject of your question in the middle, the results around it. The drawer below lists every result as text."
      captions={{ left: has("upstream") ? c.left : undefined, right: has("downstream") ? c.right : undefined }}
      onDoubleTap={(n) => { if (n.label !== "Unknown" && n.label !== "System") void startImpact(n.id); }} />
  );
}
