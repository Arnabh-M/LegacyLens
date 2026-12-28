import { ChevronRight } from "lucide-react";

import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { LABELS, displayName, namesFor } from "../../theme/labels";
import { NODE_CAP, ancestors } from "../graph/model";
import { DatasetBadge } from "../ui/DatasetBadge";
import { Tech } from "../ui/TypeBadge";
import { QueryTime } from "./ConnectionBanner";

/** System › Accounts › ACCOUNTS-CORE › ACCTUPD, each step clickable, plus the on-screen budget. */
export function Breadcrumbs() {
  const view = useGraph((s) => s.view);
  const selected = useGraph((s) => s.selected);
  const select = useGraph((s) => s.select);
  const focusOn = useGraph((s) => s.focusOn);
  const role = useSession((s) => s.role) ?? "architect";
  const dataset = useSession((s) => s.connection?.schema.dataset);
  const datasetLabel = useSession((s) => s.connection?.schema.datasetLabel);
  const count = Object.keys(view.nodes).length;
  const trail = selected && view.nodes[selected] ? [...ancestors(view, selected).reverse(), selected] : [];
  const pct = Math.min(100, (count / NODE_CAP) * 100);

  return (
    <nav aria-label="Breadcrumb" className="relative z-20 flex h-10 shrink-0 items-center gap-1.5 border-b border-line bg-surface/80 px-4 text-[13px] text-muted backdrop-blur">
      <button type="button" className="hover:text-ink" onClick={() => { select(null); focusOn([]); }}>System</button>
      {trail.map((id, i) => {
        const n = view.nodes[id];
        if (!n) return null;
        const last = i === trail.length - 1;
        return (
          <span key={id} className="flex items-center gap-1.5">
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
            <button type="button" aria-current={last ? "page" : undefined}
              onClick={() => { select(id); focusOn([id]); }}
              className={`hover:text-ink ${last ? "font-semibold text-ink" : ""} ${LABELS[n.label].mono ? "font-mono text-[12.5px]" : ""}`}>
              {displayName(n.label, n.name, role)}
            </button>
            <Tech>{namesFor(n.label, role).secondary || namesFor(n.label, role).primary}</Tech>
          </span>
        );
      })}
      {trail.length === 0 && <span className="ml-1">· double-click a bubble to open it</span>}
      <span className="ml-auto flex shrink-0 items-center gap-2.5">
        <QueryTime />
        <DatasetBadge compact dataset={dataset} datasetLabel={datasetLabel} />
      </span>
      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap" title="The map never shows more than 150 items, so it stays readable">
        {count} of {NODE_CAP} on screen
        <span className="h-1.5 w-16 overflow-hidden rounded bg-raised" aria-hidden>
          <span className={`block h-full ${pct > 85 ? "bg-warn" : "bg-info"}`} style={{ width: `${pct}%` }} />
        </span>
      </span>
    </nav>
  );
}
