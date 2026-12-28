import { PanelRightClose, X } from "lucide-react";

import { useGraph } from "../../../store/graph";
import type { GraphActions } from "../../graph/useGraphActions";
import { NodePanel } from "../../panel/NodePanel";
import { Label } from "./SxTopBar";

/**
 * Right panel: shows the selected item's details (or a minimal 1-line prompt if manually opened
 * before any node is selected). PanelRightClose collapses without clearing selection; × clears selection.
 */
export function SxRightPanel({ actions, onCollapse, onClose }: {
  actions: GraphActions; onCollapse: () => void; onClose: () => void;
}) {
  const selected = useGraph((s) => s.selected);
  return (
    <aside aria-label="Details" id="details" tabIndex={-1} data-tour="details" className="sx-slide-left flex h-full flex-col bg-[var(--sx-surface)]">
      <div className="flex h-9 shrink-0 items-center border-b border-[var(--sx-hairline)] pl-4 pr-1">
        <Label>Details</Label>
        <span className="ml-auto flex items-center">
          <button type="button" className="sx-icon-btn" aria-label="Hide panel ]" title="Hide panel ]" onClick={onCollapse}>
            <PanelRightClose className="h-4 w-4" />
          </button>
          {selected && (
            <button type="button" className="sx-icon-btn" aria-label="Deselect node" title="Deselect node" onClick={onClose}>
              <X className="h-4 w-4" />
            </button>
          )}
        </span>
      </div>
      {selected ? (
        <div className="sx-panel-body min-h-0 flex-1 overflow-hidden">
          <NodePanel key={selected} id={selected} actions={actions} hideClose />
        </div>
      ) : (
        <div className="flex flex-1 items-center justify-center px-6 text-center">
          <p className="text-[12.5px] text-[var(--sx-ink-muted)]">Click any node on the map to inspect details.</p>
        </div>
      )}
    </aside>
  );
}
