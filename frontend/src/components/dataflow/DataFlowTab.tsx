import { Route } from "lucide-react";

import { UI_SCHEMATIC } from "../../theme/flags";
import { Button } from "../ui/Button";
import { useDfAvailable } from "./api";
import { DATA_FLOW_UI, useDataFlow } from "./store";

/**
 * Contextual "Trace variable" button in the Details panel:
 * - On a Field: jumps straight to Data Flow → Variable Trace with that field traced.
 * - On a Program: jumps to Data Flow → Variable Trace with that program's variables listed.
 * Hidden when static data-flow analysis isn't available for the active dataset.
 */
export function TraceDataFlowButton({
  fieldUid,
  programName,
}: {
  fieldUid?: string;
  programName?: string;
}) {
  const available = useDfAvailable();
  if (!DATA_FLOW_UI || !UI_SCHEMATIC || !available) return null;
  if (!fieldUid && !programName) return null;

  const onClick = () => {
    if (fieldUid) useDataFlow.getState().traceField(fieldUid);
    else if (programName) useDataFlow.getState().browseProgram(programName);
  };

  return (
    <Button
      size="sm"
      tone="ghost"
      onClick={onClick}
      className="min-w-0 border border-line bg-raised !px-2 !py-1.5 !text-xs"
      title={
        fieldUid
          ? "Open Data Flow → Variable Trace with this field traced"
          : `Browse and trace variables in ${programName}`
      }
    >
      <Route className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span className="truncate">Trace variable</span>
    </Button>
  );
}
