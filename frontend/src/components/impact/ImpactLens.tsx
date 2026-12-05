import { useImpact } from "../../store/impact";
import type { Insets } from "../graph/GraphLens";
import { BandCanvas } from "./BandCanvas";

/**
 * The impact map: the shared band canvas fed by the impact stream. Hops are added as they
 * stream in; nothing moves. Double-click a node to trace the impact from it instead.
 */
export function ImpactLens({ insets }: { insets: Insets }) {
  const nodes = useImpact((s) => s.nodes);
  const edges = useImpact((s) => s.edges);
  const layout = useImpact((s) => s.layout);
  const focus = useImpact((s) => s.focus);
  const startId = useImpact((s) => s.params?.startId);
  return (
    <BandCanvas nodes={nodes} edges={edges} layout={layout} focus={focus} startId={startId} insets={insets}
      ariaLabel="Impact map: the selected item in the middle, what it depends on to the left, what it affects to the right. The drawer below lists everything as text."
      captions={{ left: "← Upstream · what it depends on", right: "Downstream · what it affects →" }}
      onDoubleTap={(n) => { if (n.label !== "Unknown") useImpact.getState().start(n); }} />
  );
}
