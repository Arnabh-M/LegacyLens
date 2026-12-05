import { ArrowRight } from "lucide-react";

import type { EvidenceRef, NodeLabel } from "../../api/types";
import { useSession } from "../../store/session";
import { LABELS } from "../../theme/labels";
import { chipTitle } from "./evidence";
import { highlight } from "./highlight";

/** What a sentence is based on: one node or one link of the graph. Clicking it highlights that
 * node (a link: both ends) on the map that is showing. Line style follows confidence, as on the
 * map: inferred dashed, unresolved dotted. */
export function EvidenceChip({ ev, bring }: { ev: EvidenceRef; bring?: (ids: string[]) => Promise<void> }) {
  const theme = useSession((s) => s.theme);
  const meta = ev.kind === "node" ? LABELS[ev.label as NodeLabel] : undefined;
  const Icon = meta?.icon ?? ArrowRight;
  const line = ev.confidence === "inferred" ? "border-dashed" : ev.confidence === "unresolved" ? "border-dotted border-danger" : "";
  return (
    <button type="button" onClick={() => void highlight(ev.nodeIds, bring)} title={chipTitle(ev)}
      aria-label={`Evidence: ${chipTitle(ev)}. Show on the map`}
      className={`mx-0.5 inline-flex max-w-[220px] items-center gap-1 rounded-full border border-line bg-raised px-1.5 py-px align-baseline font-mono text-[11px] text-ink hover:border-accent ${line}`}>
      <Icon className="h-3 w-3 shrink-0" style={meta ? { color: meta.color[theme] } : undefined} aria-hidden />
      <span className="truncate">{ev.kind === "edge" ? `${ev.label.toLowerCase()} ${ev.name}` : ev.name}</span>
    </button>
  );
}
