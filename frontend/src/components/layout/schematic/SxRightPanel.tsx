import { Pin, PinOff, X } from "lucide-react";

import { useGraph } from "../../../store/graph";
import { useUiLayout } from "../../../store/uiLayout";
import type { GraphActions } from "../../graph/useGraphActions";
import { NodePanel } from "../../panel/NodePanel";
import { Label } from "./SxTopBar";

/**
 * Right panel (GRAPH_UI_PROMPT §8): the details of the selected item. Closed until something is
 * selected; × closes it (the selection stays); the pin keeps it open with nothing selected.
 */
export function SxRightPanel({ actions, onClose }: { actions: GraphActions; onClose: () => void }) {
  const selected = useGraph((s) => s.selected);
  const pinned = useUiLayout((s) => s.pinned);
  const setPinned = useUiLayout((s) => s.setPinned);
  return (
    <aside aria-label="Details" id="details" tabIndex={-1} data-tour="details" className="sx-in-slide flex h-full flex-col bg-[var(--sx-surface)]">
      <div className="flex h-9 shrink-0 items-center border-b border-[var(--sx-hairline)] pl-4 pr-1">
        <Label>Details</Label>
        <span className="ml-auto flex">
          <button type="button" className="sx-icon-btn" aria-pressed={pinned} aria-label={pinned ? "Unpin: close when nothing is selected" : "Pin: keep open"} title={pinned ? "Unpin" : "Pin open"}
            onClick={() => setPinned(!pinned)}>{pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}</button>
          <button type="button" className="sx-icon-btn" aria-label="Close the details panel (])" title="Close (])" onClick={onClose}><X className="h-4 w-4" /></button>
        </span>
      </div>
      <div className="sx-panel-body min-h-0 flex-1 overflow-y-auto">
        {selected ? <NodePanel key={selected} id={selected} actions={actions} /> : (
          <p className="p-5 text-[13px] text-[var(--sx-ink-muted)]">Select anything on the map to see what it is, why it is risky to change, and what it connects to.</p>
        )}
      </div>
    </aside>
  );
}
