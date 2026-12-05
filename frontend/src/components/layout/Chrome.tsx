import { ArrowRightLeft, CircleDot, Grid3x3, LayoutList, Rows3, X } from "lucide-react";
import { useRef } from "react";

import { useLens, type LensId } from "../../store/lens";
import { useLensResult } from "../lenses/LensView";
import { HOME } from "../role/home";
import { ROLES } from "../role/RolePicker";
import { HonestyMeter } from "../ui/HonestyMeter";
import { useSession } from "../../store/session";
import { useUi } from "../../store/ui";
import { Kbd } from "../ui/TypeBadge";
import { useFocusTrap } from "../ui/useFocusTrap";

const LENSES: { id: LensId; label: string; icon: typeof CircleDot; hint: string }[] = [
  { id: "graph", label: "Graph", icon: CircleDot, hint: "The map" },
  { id: "table", label: "Table", icon: Rows3, hint: "Ranked, sortable list" },
  { id: "matrix", label: "Matrix", icon: Grid3x3, hint: "Who depends on whom, module by module" },
  { id: "lineage", label: "Lineage", icon: ArrowRightLeft, hint: "How data flows: data item → programs → tables → jobs" },
  { id: "cards", label: "Cards", icon: LayoutList, hint: "One plain-language card per item" },
];

/** Lens switcher (keys 1–5). Every lens shows the same result and the same selection. */
export function LensTabs({ left, right, bottom = 16 }: { left: number; right: number; bottom?: number }) {
  const lens = useLens((s) => s.lens);
  const setLens = useLens((s) => s.setLens);
  const role = useSession((s) => s.role) ?? "architect";
  const suggested = HOME[role].lens === "graph" ? HOME[role].suggested : null; // the home lens needs no marker
  const roleTitle = ROLES.find((r) => r.id === role)?.title ?? role;
  return (
    <div data-tour="lenses" className="ll-panel absolute z-20 flex gap-1 p-1"
      style={{ left: `calc(${left}px + (100% - ${left + right}px) / 2)`, transform: "translateX(-50%)", bottom }}>
      <div role="tablist" aria-label="Lenses" className="flex gap-1">
      {LENSES.map(({ id, label, icon: Icon, hint }, i) => {
        const on = id === lens;
        const forYou = id === suggested;
        return (
          <button key={id} type="button" role="tab" aria-selected={on} aria-controls={on && id !== "graph" ? `lens-${id}` : undefined}
            title={`${label}: ${hint} (${i + 1})${forYou ? ` · suggested for the ${roleTitle} role` : ""}`} onClick={() => setLens(id)}
            className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] ${on ? "bg-raised font-semibold text-ink" : "text-muted hover:text-ink"}`}>
            <Icon className="h-3.5 w-3.5" aria-hidden /> {label}
            {forYou && !on && <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-label="suggested for your role" />}
          </button>
        );
      })}
      </div>
      <LensMeter />
    </div>
  );
}

/** How sure the links of the result on screen are, whichever lens shows it (D-066). */
function LensMeter() {
  const result = useLensResult();
  if (!result.edges.length) return null;
  return <span className="ml-1 flex items-center border-l border-line pl-1"><HonestyMeter edges={result.edges} variant="compact" /></span>;
}

const SHORTCUTS: [string[], string][] = [
  [["/"], "Search"],
  [["A"], "Ask a question in plain English"],
  [["1", "2", "3", "4", "5"], "Graph, Table, Matrix, Lineage, Cards"],
  [["Esc"], "Clear the selection, then leave the impact map, then close the question"],
  [["Enter"], "Open or close the selected item"],
  [["C"], "Show connections of the selected item"],
  [["F"], "Fit the selected item (or everything)"],
  [["I"], "What breaks if the selected item changes (impact)"],
  [["?"], "This list"],
];

export function ShortcutsDialog() {
  const open = useUi((s) => s.shortcutsOpen);
  const setOpen = useUi((s) => s.setShortcutsOpen);
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, open);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/60" onClick={() => setOpen(false)}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="kb-title" className="ll-panel ll-enter w-[380px] p-5"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center">
          <h2 id="kb-title" className="font-bold">Keyboard shortcuts</h2>
          <button type="button" aria-label="Close" autoFocus onClick={() => setOpen(false)} className="ml-auto text-muted hover:text-ink"><X className="h-4 w-4" /></button>
        </div>
        <dl className="mt-3 grid gap-2 text-[13px]">
          {SHORTCUTS.map(([keys, what]) => (
            <div key={what} className="flex items-center justify-between">
              <dt className="text-muted">{what}</dt>
              <dd className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-muted">Mouse: click to select, double-click to open, drag to move, scroll to zoom.</p>
      </div>
    </div>
  );
}
