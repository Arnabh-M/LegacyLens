import type { ChangeTag, ComponentCard } from "../../api/types";
import { useSession } from "../../store/session";
import { LABELS, namesFor } from "../../theme/labels";
import { RiskBadge } from "../panel/RiskBreakdown";
import { TagChip } from "./bits";
import { selectEverywhere, showOnMap } from "./select";

/** One component in plain language: what it is for, what it reads and writes, which rules
 * and jobs touch it, its risk. Click to select it everywhere; double-click to see it on the map. */
export function KnowledgeCard({ card, tag, selected, isStart }: { card: ComponentCard; tag: ChangeTag | null; selected: boolean; isStart: boolean }) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const m = LABELS[card.label];
  const Icon = m.icon;
  const { primary, secondary } = namesFor(card.label, role);
  return (
    <article aria-current={selected ? "true" : undefined} tabIndex={0} aria-label={`${primary} ${card.name}`}
      onClick={() => selectEverywhere(card.id)} onDoubleClick={() => showOnMap(card.id)}
      onKeyDown={(e) => { if (e.key === "Enter") selectEverywhere(card.id); }}
      className={`flex cursor-pointer flex-col gap-2 rounded-xl border bg-raised/50 p-3.5 outline-none transition-colors hover:border-line-strong focus-visible:border-accent ${selected ? "border-accent shadow-[0_0_0_1px_var(--ll-accent)]" : "border-line"}`}>
      <header className="flex items-start gap-2">
        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-surface" style={{ color: m.color[theme] }}>
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-semibold ${m.mono ? "font-mono text-[13.5px]" : ""}`} title={card.name}>{card.name}</span>
          <span className="block text-xs text-muted">{primary}{secondary && <span className="font-mono"> · {secondary}</span>}{card.where && <> · <span className="font-mono">{card.where}</span></>}</span>
        </span>
        {isStart && <span className="rounded-full bg-accent px-2 py-px text-[11px] font-semibold text-on-accent">Start</span>}
      </header>
      {(card.riskScore !== null && card.riskBand) || tag ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {card.riskScore !== null && card.riskBand && <RiskBadge score={card.riskScore} band={card.riskBand} />}
          {tag && <TagChip tag={tag} />}
        </div>
      ) : null}
      <p className="line-clamp-3 text-[13px] leading-snug">{card.purpose}</p>
      <dl className="grid gap-1.5 text-xs">
        {card.sections.map((s) => (
          <div key={s.key}>
            <dt className="font-semibold text-muted">{s.title}{s.total > 1 && <span className="font-normal"> · {s.total}</span>}</dt>
            <dd className="font-mono text-[11.5px] leading-relaxed">
              {s.items.join(", ")}{s.total > s.items.length && <span className="font-sans text-muted"> and {s.total - s.items.length} more</span>}
            </dd>
          </div>
        ))}
      </dl>
    </article>
  );
}
