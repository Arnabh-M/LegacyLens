import { Route } from "lucide-react";

import { UI_SCHEMATIC } from "../../theme/flags";
import { Button } from "../ui/Button";
import { useDfAvailable } from "./api";
import { DATA_FLOW_UI, useDataFlow } from "./store";

/** The "Data flow" tab in the schematic lens bar (same look as the lens tabs next to it). */
export function DataFlowTab() {
  const open = useDataFlow((s) => s.open);
  useDfAvailable(); // warm the availability check while the workspace loads (one request per database)
  if (!DATA_FLOW_UI) return null;
  return (
    <button type="button" role="tab" aria-selected={open} aria-controls={open ? "lens-dataflow" : undefined}
      title="Data flow: trace how a value moves through the COBOL source, without running it"
      onClick={() => useDataFlow.getState().setOpen(!open)}
      className={`whitespace-nowrap border-b-[3px] pb-2.5 text-[13px] ${open ? "border-[var(--sx-brand)] font-semibold text-[var(--sx-ink)]" : "border-transparent text-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]"}`}>
      Data flow
    </button>
  );
}

/**
 * "Trace Data Flow" in a Field's details: opens the explorer on that field. The trace endpoint
 * accepts the field uid; several programs → the explorer asks which one. Hidden when the analysis
 * isn't available for this dataset, so other datasets look exactly as before.
 */
export function TraceDataFlowButton({ fieldUid }: { fieldUid: string }) {
  const available = useDfAvailable();
  // The explorer lives in the schematic workspace only; the classic UI keeps its panel unchanged.
  if (!DATA_FLOW_UI || !UI_SCHEMATIC || !available) return null;
  return (
    <Button size="sm" tone="ghost" onClick={() => useDataFlow.getState().traceField(fieldUid)}
      title="Trace how this field's value moves through the COBOL source">
      <Route className="h-3.5 w-3.5" /> Trace Data Flow
    </Button>
  );
}
