import { PanelLeftClose } from "lucide-react";

import type { NodeLabel } from "../../../api/types";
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
 * Left rail (context-aware for base Graph view): Show (types with tag and live count),
 * Edge confidence (with the line style each one uses: the legend), and Risk.
 */
export function SxLeftRail({ onCollapse }: { onCollapse: () => void }) {
  const result = useLensResult();
  const role = useSession((s) => s.role) ?? "architect";
  const hiddenTypes = useUiLayout((s) => s.hiddenTypes);
  const hiddenConf = useUiLayout((s) => s.hiddenConfidence);
  const hiddenRisk = useUiLayout((s) => s.hiddenRisk);
  const { toggleType, toggleConfidence, toggleRisk, resetFilters } = useUiLayout.getState();
  const activeFilterCount = hiddenTypes.length + hiddenConf.length + hiddenRisk.length;

  const counts: Partial<Record<NodeLabel, number>> = {};
  for (const n of result.nodes) counts[n.label] = (counts[n.label] ?? 0) + 1;
  const conf = { certain: 0, inferred: 0, unresolved: 0 };
  for (const e of result.edges) conf[e.confidence]++;
  const types = LABEL_ORDER.filter((l) => l !== "Unknown" && ((counts[l] ?? 0) > 0 || hiddenTypes.includes(l)));

  return (
    <aside aria-label="Filters and legend" className="sx-slide-right flex h-full flex-col gap-5 overflow-y-auto bg-[var(--sx-surface)] px-4 py-3.5">
      <div className="flex items-center gap-1.5">
        <Label>Show</Label>
        <span className="ml-auto flex items-center gap-1">
          {activeFilterCount > 0 && (
            <button type="button" onClick={resetFilters} title="Reset all filters"
              className="border border-[var(--sx-hairline)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--sx-brand-text)] hover:border-[var(--sx-brand)] hover:bg-[var(--sx-surface-alt)]">
              Reset
            </button>
          )}
          <button type="button" className="sx-icon-btn -mr-2" aria-label="Hide filters and legend [" title="Hide filters &amp; legend [" onClick={onCollapse}>
            <PanelLeftClose className="h-4 w-4" />
          </button>
        </span>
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
    </aside>
  );
}
