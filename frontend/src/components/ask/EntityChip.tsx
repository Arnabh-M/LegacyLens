import { ChevronDown, Info } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { EntityOption, MatchedEntity } from "../../api/types";
import { useAsk } from "../../store/ask";
import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { LABELS, displayName } from "../../theme/labels";
import { TypeBadge } from "../ui/TypeBadge";

const how = (score: number) =>
  score >= 0.99 ? "exact match" : score >= 0.9 ? "same name, written differently" : `close match (${Math.round(score * 100)}%)`;

/** A matched name as a chip. Click: the entity preview (what it is, how sure we are) and the
 * closest alternatives, any of which can be used instead. */
export function EntityChip({ entity }: { entity: MatchedEntity }) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const pick = useAsk((s) => s.pick);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const m = LABELS[entity.label];
  const Icon = m.icon;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc, true); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}
        title={`“${entity.text}” → ${entity.context}`}
        className="flex h-7 max-w-[340px] items-center gap-1.5 rounded-full border border-line bg-raised pl-2 pr-1.5 text-[13px] hover:border-line-strong">
        <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
        <span className={`font-semibold ${m.mono ? "font-mono text-[12.5px]" : ""}`}>{displayName(entity.label, entity.name, role)}</span>
        <span className="truncate text-xs text-muted">{entity.context}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />
      </button>
      {open && (
        <div role="dialog" aria-label={`About ${entity.name}`} className="ll-panel ll-enter absolute left-0 top-9 z-40 w-[360px] p-3 text-[13px]">
          <p className="text-xs text-muted">You wrote “<span className="font-mono">{entity.text}</span>”. We matched:</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className={`font-bold ${m.mono ? "font-mono" : ""}`}>{displayName(entity.label, entity.name, role)}</span>
            <TypeBadge label={entity.label} />
          </div>
          <p className="mt-1 text-muted">{entity.context} · {how(entity.score)}</p>
          <button type="button" onClick={() => { useGraph.getState().select(entity.id); setOpen(false); }}
            className="mt-2 flex items-center gap-1.5 text-accent-text hover:underline">
            <Info className="h-3.5 w-3.5" aria-hidden /> Show its details in the side panel
          </button>
          {entity.alternatives.length > 0 && (
            <>
              <p className="ll-section mt-3">Not this one? Use instead</p>
              <ul className="grid gap-1">
                {entity.alternatives.map((a) => <Alternative key={a.id} option={a} onPick={() => { setOpen(false); void pick(entity.text, a.id); }} />)}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export function Alternative({ option, onPick }: { option: EntityOption; onPick: () => void }) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const m = LABELS[option.label];
  const Icon = m.icon;
  return (
    <li>
      <button type="button" onClick={onPick}
        className="flex w-full items-start gap-2 rounded-lg border border-line px-2.5 py-1.5 text-left hover:border-accent hover:bg-raised">
        <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
        <span className="min-w-0">
          <span className={`block font-semibold ${m.mono ? "font-mono text-[12.5px]" : ""}`}>{displayName(option.label, option.name, role)}</span>
          <span className="block truncate text-xs text-muted">{option.context}</span>
        </span>
      </button>
    </li>
  );
}
