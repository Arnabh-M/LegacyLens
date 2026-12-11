import { ChevronLeft } from "lucide-react";

import type { NodeLabel } from "../../../api/types";
import { useLens, type GroupBy } from "../../../store/lens";
import { useSession } from "../../../store/session";
import { useUiLayout } from "../../../store/uiLayout";
import { LABEL_ORDER, namesFor } from "../../../theme/labels";
import { TAG } from "../../graph/schematic/nodes";
import { useLensResult } from "../../lenses/LensView";
import { Label } from "./SxTopBar";

const plural = (s: string) => (s.endsWith("s") ? s : `${s}s`);
const UP: ReadonlySet<NodeLabel> = new Set(["Program", "Job", "Transaction", "Paragraph"]);
const DOWN: ReadonlySet<NodeLabel> = new Set(["Table", "Column", "BusinessRule"]);
const CONF = [
  { id: "certain", label: "Certain", hint: "read in the code", dash: undefined },
  { id: "inferred", label: "Inferred", hint: "deduced", dash: "5 3" },
  { id: "unresolved", label: "Unresolved", hint: "target unknown", dash: "1.5 3" },
] as const;

/**
 * Left rail (GRAPH_UI_PROMPT §8): Show (types with tag and live count), Edge confidence (with the
 * line style each one uses: the legend), Risk, Group by, and the layout-is-locked note. The filters
 * only hide things on the drawing; every count and export still includes them.
 */
export function SxLeftRail({ onCollapse }: { onCollapse: () => void }) {
  const result = useLensResult();
  const role = useSession((s) => s.role) ?? "architect";
  const hiddenTypes = useUiLayout((s) => s.hiddenTypes);
  const hiddenConf = useUiLayout((s) => s.hiddenConfidence);
  const hiddenRisk = useUiLayout((s) => s.hiddenRisk);
  const { toggleType, toggleConfidence, toggleRisk } = useUiLayout.getState();
  const groupBy = useLens((s) => s.groupBy);
  const setGroupBy = useLens((s) => s.setGroupBy);

  const counts: Partial<Record<NodeLabel, number>> = {};
  for (const n of result.nodes) counts[n.label] = (counts[n.label] ?? 0) + 1;
  const conf = { certain: 0, inferred: 0, unresolved: 0 };
  for (const e of result.edges) conf[e.confidence]++;
  const types = LABEL_ORDER.filter((l) => l !== "Unknown" && ((counts[l] ?? 0) > 0 || hiddenTypes.includes(l)));

  return (
    <aside aria-label="Filters and legend" className="flex h-full flex-col gap-5 overflow-y-auto bg-[var(--sx-surface)] px-4 py-3.5">
      <div className="flex items-center">
        <Label>Show</Label>
        <button type="button" className="sx-icon-btn ml-auto -mr-2" aria-label="Collapse filters ([)" title="Collapse ([)" onClick={onCollapse}><ChevronLeft className="h-4 w-4" /></button>
      </div>
      <div className="-mt-4 grid">
        {types.map((l) => (
          <label key={l} className="flex cursor-pointer items-center gap-2 py-1 text-[12px]" title={namesFor(l, role).secondary || undefined}>
            <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--sx-ink)]" checked={!hiddenTypes.includes(l)} onChange={() => toggleType(l)} />
            <span className="sx-tag" data-dir={UP.has(l) ? "up" : DOWN.has(l) ? "down" : undefined}>{TAG[l]}</span>
            <span className="flex-1">{plural(namesFor(l, role).primary)}</span>
            <span className="sx-mono text-[11px] text-[var(--sx-ink-muted)]">{counts[l] ?? 0}</span>
          </label>
        ))}
        {types.length === 0 && <p className="text-[12px] text-[var(--sx-ink-muted)]">Nothing on screen yet.</p>}
      </div>

      <div>
        <Label>Edge confidence</Label>
        <div className="mt-1 grid">
          {CONF.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-2 py-1 text-[12px]">
              <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--sx-ink)]" checked={!hiddenConf.includes(c.id)} onChange={() => toggleConfidence(c.id)} />
              <svg width="26" height="8" aria-hidden><line x1="1" y1="4" x2="25" y2="4" style={{ stroke: "var(--sx-ink)", strokeWidth: 1.5, strokeDasharray: c.dash }} /></svg>
              <span className="flex-1">{c.label} <span className="text-[var(--sx-ink-muted)]">· {c.hint}</span></span>
              <span className="sx-mono text-[11px] text-[var(--sx-ink-muted)]">{conf[c.id]}</span>
            </label>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-[var(--sx-ink-muted)]">
          Blue = upstream (what it depends on). Orange = downstream (what it affects). A yellow diamond is a call we could not resolve.
        </p>
      </div>

      <div>
        <Label>Risk</Label>
        <div className="mt-2 flex gap-1.5" role="group" aria-label="Show risk levels">
          {(["low", "medium", "high"] as const).map((r) => {
            const on = !hiddenRisk.includes(r);
            return (
              <button key={r} type="button" aria-pressed={on} onClick={() => toggleRisk(r)}
                className="border border-[var(--sx-ink)] px-2 py-0.5 text-[11px] capitalize"
                style={on ? { background: "var(--sx-ink)", color: "var(--sx-on-fill)" } : undefined}>{r}</button>
            );
          })}
        </div>
      </div>

      <div>
        <Label>Group by</Label>
        <select aria-label="Group by" value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)}
          className="mt-2 w-full border border-[var(--sx-ink)] bg-[var(--sx-surface)] px-2 py-1.5 text-[12px] text-[var(--sx-ink)]">
          <option value="area">Business area</option>
          <option value="cluster">Cluster (calls each other a lot)</option>
        </select>
        <p className="mt-1 text-[11px] text-[var(--sx-ink-muted)]">Used by the Matrix and Cards lenses.</p>
      </div>

      <div className="flex-1" />
      <p className="border-t border-[var(--sx-hairline)] pt-2.5 text-[11px] leading-snug text-[var(--sx-ink-muted)]">
        Layout is locked. Expanding a group never moves the rest of the map.
      </p>
    </aside>
  );
}
