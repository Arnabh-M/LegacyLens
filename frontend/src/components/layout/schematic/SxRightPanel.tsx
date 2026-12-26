import { ClipboardList, GitPullRequest, Loader2, Pin, PinOff, Waypoints, X } from "lucide-react";
import { useState } from "react";

import { useGraph } from "../../../store/graph";
import { useUiLayout } from "../../../store/uiLayout";
import { useAuditDialog } from "../../audit/audit";
import type { GraphActions } from "../../graph/useGraphActions";
import { startImpact } from "../../impact/start";
import { resolveSampleFieldId } from "../../lenses/sampleField";
import { NodePanel } from "../../panel/NodePanel";
import { usePrDialog } from "../../pr/pr";
import { Button } from "../../ui/Button";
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
        {selected ? <NodePanel key={selected} id={selected} actions={actions} /> : <BriefingCard />}
      </div>
    </aside>
  );
}

function BriefingCard() {
  const nodes = useGraph((s) => s.view.nodes);
  const edges = useGraph((s) => s.edges);
  const [tracing, setTracing] = useState(false);

  const nodeList = Object.values(nodes);
  const domainCount = nodeList.filter((n) => n.label === "Domain").length;
  const blindSpots = Object.values(edges).filter((e) => e.confidence === "unresolved").length;

  const traceSample = async () => {
    setTracing(true);
    try {
      const id = await resolveSampleFieldId();
      if (id) void startImpact(id);
    } finally {
      setTracing(false);
    }
  };

  return (
    <div className="ll-enter grid gap-4 p-5" data-testid="workspace-briefing">
      <div>
        <p className="sx-label text-[10.5px] uppercase tracking-wider text-[var(--sx-ink-muted)]">Workspace briefing</p>
        <h2 className="mt-1 text-[16px] font-bold tracking-tight text-[var(--sx-ink)]">Select any node on the map</h2>
        <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--sx-ink-muted)]">
          Inspect its plain-English role, risk breakdown, COBOL source snippet, and downstream blast radius.
        </p>
      </div>

      <div className="grid grid-cols-3 gap-2 rounded-[10px] border border-line bg-raised p-2.5 text-center">
        <div>
          <div className="font-mono text-[15px] font-bold text-ink">{nodeList.length}</div>
          <div className="text-[11px] text-muted">Loaded</div>
        </div>
        <div>
          <div className="font-mono text-[15px] font-bold text-ink">{domainCount}</div>
          <div className="text-[11px] text-muted">Domains</div>
        </div>
        <div>
          <div className="font-mono text-[15px] font-bold text-ink">{blindSpots}</div>
          <div className="text-[11px] text-muted">Blind spots</div>
        </div>
      </div>

      <div className="grid gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Quick actions</p>
        <Button size="sm" tone="primary" className="justify-start" disabled={tracing} onClick={() => void traceSample()}>
          {tracing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Waypoints className="h-3.5 w-3.5" />}
          Trace sample field
        </Button>
        <Button size="sm" className="justify-start" onClick={() => usePrDialog.getState().setOpen(true)}>
          <GitPullRequest className="h-3.5 w-3.5" /> Open Analyze PR
        </Button>
        <Button size="sm" className="justify-start" onClick={() => useAuditDialog.getState().openTo("orphans")}>
          <ClipboardList className="h-3.5 w-3.5" /> Open Junk &amp; Audit
        </Button>
      </div>
    </div>
  );
}
