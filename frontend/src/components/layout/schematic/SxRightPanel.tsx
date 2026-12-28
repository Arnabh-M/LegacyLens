import { PanelRightClose, X } from "lucide-react";

import { useGraph } from "../../../store/graph";
import type { GraphActions } from "../../graph/useGraphActions";
import { NodePanel } from "../../panel/NodePanel";
import { Label } from "./SxTopBar";

/**
 * Right panel: shows the selected item's details. Hidden completely (0px) until a node is selected;
 * PanelRightClose hides the panel while keeping selection; × clears selection and closes it.
 */
export function SxRightPanel({ actions, onCollapse, onClose }: {
  actions: GraphActions; onCollapse: () => void; onClose: () => void;
}) {
  const selected = useGraph((s) => s.selected);
  if (!selected) return null;
  return (
    <aside aria-label="Details" id="details" tabIndex={-1} data-tour="details" className="sx-in-slide flex h-full flex-col bg-[var(--sx-surface)]">
      <div className="flex h-9 shrink-0 items-center border-b border-[var(--sx-hairline)] pl-4 pr-1">
        <Label>Details</Label>
        <span className="ml-auto flex items-center">
          <button type="button" className="sx-icon-btn" aria-label="Hide panel ]" title="Hide panel ]" onClick={onCollapse}>
            <PanelRightClose className="h-4 w-4" />
          </button>
          <button type="button" className="sx-icon-btn" aria-label="Deselect node" title="Deselect node" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </span>
      </div>
      <div className="sx-panel-body min-h-0 flex-1 overflow-hidden">
        <NodePanel key={selected} id={selected} actions={actions} hideClose />
      </div>
    </aside>
  );
}
