import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { LABELS, LABEL_ORDER, namesFor } from "../../theme/labels";
import { THEMES } from "../../theme/tokens";
import { Term } from "../ui/Term";
import { Kbd } from "../ui/TypeBadge";

const GLOSS: Partial<Record<string, string>> = { Domain: "Domain", Module: "Module", Paragraph: "Paragraph",
  Copybook: "Copybook", Field: "Field", Job: "Job", Transaction: "Transaction", Unknown: "Unknown" };

/** What every colour, icon and line style means, with live counts of what is on screen. */
export function LeftRail({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const view = useGraph((s) => s.view);
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const t = THEMES[theme];
  const counts: Record<string, number> = {};
  for (const n of Object.values(view.nodes)) counts[n.label] = (counts[n.label] ?? 0) + 1;

  if (!open)
    return (
      <button type="button" onClick={onToggle} aria-label="Show legend"
        className="ll-panel absolute left-4 top-4 z-20 flex h-9 w-9 items-center justify-center text-muted hover:text-ink">
        <PanelLeftOpen className="h-4 w-4" />
      </button>
    );

  return (
    <aside aria-label="Legend" className="ll-panel absolute bottom-4 left-4 top-4 z-20 flex w-[256px] flex-col overflow-y-auto overflow-x-hidden p-4">
      <div className="flex items-center">
        <h2 className="ll-section mb-0">Legend</h2>
        <button type="button" onClick={onToggle} aria-label="Hide legend" className="ml-auto text-muted hover:text-ink">
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>
      <p className="mb-2 mt-1 text-xs text-muted">Shape, icon and colour all say what a thing is.</p>
      <ul className="grid gap-0.5">
        {LABEL_ORDER.map((l) => {
          const m = LABELS[l];
          const Icon = m.icon;
          const { primary, secondary } = namesFor(l, role);
          const c = counts[l] ?? 0;
          return (
            <li key={l} className="flex items-start gap-2 py-1 text-[13px]">
              <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1">{primary} {GLOSS[l] && <Term k={GLOSS[l]!} />}</span>
                {secondary && <span className="block font-mono text-[10.5px] text-muted">{secondary}</span>}
              </span>
              {c > 0 && <span className="rounded bg-raised px-1.5 font-mono text-[11px] text-ink" title={`${c} on screen`}>{c}</span>}
            </li>
          );
        })}
      </ul>

      <h2 className="ll-section mt-4">Links <Term k="Confidence" /></h2>
      <ul className="grid gap-1.5 text-[13px]">
        <LineKey color={t.edge} label="Certain" hint="found in the code" />
        <LineKey color={t.edge} dash="6 4" label="Inferred" hint="deduced" />
        <LineKey color={t.danger} dash="2 4" label="Unresolved" hint="couldn't be worked out" />
        <LineKey color={t.info} width={4} label="Depends on" hint="width = weight" />
      </ul>

      <h2 className="ll-section mt-4">Size &amp; glow <Term k="Risk" /></h2>
      <p className="text-xs leading-relaxed text-muted">
        Bigger programs are riskier to change. A <span className="font-semibold text-danger">red glow</span> marks high risk,
        <span className="font-semibold text-warn"> amber</span> medium.
      </p>

      <h2 className="ll-section mt-4">Grouped by</h2>
      <p className="text-xs leading-relaxed text-muted">
        The map nests by <span className="font-semibold text-ink">business area</span> › program group › program.
        To group by <span className="font-semibold text-ink">cluster</span> (programs that call each other a lot) <Term k="Community" />,
        use the Matrix (<Kbd>3</Kbd>) or Cards (<Kbd>5</Kbd>) lens.
      </p>
    </aside>
  );
}

function LineKey({ color, dash, width = 2, label, hint }: { color: string; dash?: string; width?: number; label: string; hint: string }) {
  return (
    <li className="flex items-center gap-2.5">
      <svg width="34" height="8" aria-hidden><line x1="1" y1="4" x2="33" y2="4" stroke={color} strokeWidth={width} strokeDasharray={dash} strokeLinecap="round" /></svg>
      <span>{label}</span><span className="text-xs text-muted">{hint}</span>
    </li>
  );
}
