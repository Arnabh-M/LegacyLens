// Small pieces the lenses share: name with icon, change tag, confidence, risk, type filter chips.

import { AlertTriangle } from "lucide-react";

import { errorText } from "../../api/client";
import type { ChangeTag, Confidence, NodeLabel } from "../../api/types";
import { useSession } from "../../store/session";
import { LABELS, namesFor } from "../../theme/labels";
import { TAG_STYLE, TAG_TEXT } from "../impact/summary";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Toaster";

export function NodeName({ label, name }: { label: NodeLabel; name: string }) {
  const theme = useSession((s) => s.theme);
  const m = LABELS[label];
  const Icon = m.icon;
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
      <span className={`truncate ${m.mono ? "font-mono text-[12.5px]" : ""} font-semibold`}>{name}</span>
    </span>
  );
}

export function TagChip({ tag }: { tag: ChangeTag }) {
  return (
    <span title={TAG_TEXT[tag].hint} className={`whitespace-nowrap rounded-full border px-2 py-px text-[11px] font-semibold ${TAG_STYLE[tag]}`}>
      {TAG_TEXT[tag].label}
    </span>
  );
}

const CONF_TEXT: Record<Confidence, { text: string; style: string; hint: string }> = {
  certain: { text: "Certain", style: "border-line-strong text-muted", hint: "Seen directly in the code" },
  inferred: { text: "Inferred", style: "border-dashed border-line-strong text-muted", hint: "Deduced, not seen directly: check it" },
  unresolved: { text: "Unresolved", style: "border-dotted border-danger text-danger", hint: "Only known at run time" },
};

/** Same line styles as the map: certain solid, inferred dashed, unresolved dotted red. */
export function ConfidenceChip({ c }: { c: Confidence }) {
  const t = CONF_TEXT[c];
  return <span title={t.hint} className={`whitespace-nowrap rounded-full border px-2 py-px text-[11px] ${t.style}`}>{t.text}</span>;
}

const BAND_STYLE: Record<string, string> = { high: "text-danger", medium: "text-warn", low: "text-ok" };
const BAND_MARK: Record<string, string> = { high: "▲", medium: "■", low: "●" };

export function RiskCell({ risk, band }: { risk: number | null; band: string | null }) {
  if (risk === null) return <span className="text-muted">–</span>;
  return (
    <span className={`inline-flex items-center gap-1 tabular-nums font-semibold ${BAND_STYLE[band ?? ""] ?? ""}`} title={`${band ?? ""} risk`}>
      <span aria-hidden className="text-[10px]">{BAND_MARK[band ?? ""] ?? ""}</span>{risk}
    </span>
  );
}

/** Toggle chips, one per type with its count; none pressed = all types. */
export function TypeChips({ counts, on, toggle }: { counts: [NodeLabel, number][]; on: ReadonlySet<NodeLabel>; toggle: (l: NodeLabel) => void }) {
  const role = useSession((s) => s.role) ?? "architect";
  return (
    <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto py-0.5" role="group" aria-label="Show only these types">
      {counts.map(([label, n]) => (
        <button key={label} type="button" aria-pressed={on.has(label)} onClick={() => toggle(label)}
          className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs ${on.has(label) ? "border-accent bg-raised text-ink" : "border-line text-muted hover:text-ink"}`}>
          {namesFor(label, role).primary} · {n}
        </button>
      ))}
    </div>
  );
}

export function toggled<T>(set: ReadonlySet<T>, v: T): Set<T> {
  const next = new Set(set);
  if (next.has(v)) next.delete(v); else next.add(v);
  return next;
}

export function SkeletonLines({ n }: { n: number }) {
  return (
    <div className="grid gap-2" role="status" aria-busy="true" aria-label="Loading">
      {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-4" />)}
    </div>
  );
}

/** A failed load: what happened, in words a person can act on, and a way to try again. */
export function LoadFailed({ what, error, retry, className = "" }: { what: string; error: unknown; retry: () => void; className?: string }) {
  return (
    <div role="alert" className={`flex items-start gap-2.5 text-[13px] ${className}`}>
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden />
      <div>
        <p><span className="font-semibold">Couldn't load {what}.</span> {errorText(error)}</p>
        <Button size="sm" className="mt-2" onClick={retry}>Try again</Button>
      </div>
    </div>
  );
}
