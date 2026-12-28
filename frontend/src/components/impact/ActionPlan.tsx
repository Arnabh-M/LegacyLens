import { ChevronDown, ChevronRight, CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { create } from "zustand";

import type { ActionBucket, ActionItem, ApprovalTier } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useImpact } from "../../store/impact";
import { useSession } from "../../store/session";
import { namesFor } from "../../theme/labels";
import { Tech } from "../ui/TypeBadge";
import { BUCKETS, BUCKET_COLOR, BUCKET_TEXT, TIER_COLOR, bucketCounts, itemsIn, planText, stripShares, tierText } from "./actions";

type Focus = ActionBucket | "tier";

/** Clicking a count (or the tier badge) on the bar asks the drawer to open the action plan there. */
export const useActionFocus = create<{ bucket: Focus | null; n: number; show: (b: Focus) => void }>()(
  (set, get) => ({ bucket: null, n: 0, show: (bucket) => set({ bucket, n: get().n + 1 }) }));

function pick(id: string) {
  useGraph.getState().select(id);
  useImpact.getState().focusOn([id]);
}

/** Colour for the `ll-tone` class: a CSS variable, so the Schematic rule that inks inline
 * `color` styles (per-type colours) leaves the traffic light alone. */
const tone = (b: ActionBucket | null): CSSProperties => ({ "--tone": b ? BUCKET_COLOR[b] : "var(--ll-muted)" }) as CSSProperties;

/** Each bucket has its own shape as well as its colour, so it reads without colour too. */
export function BucketMark({ b, size = 15 }: { b: ActionBucket; size?: number }) {
  const style = { ...tone(b), width: size, height: size };
  if (b === "must_change") return <OctagonAlert aria-hidden style={style} className="ll-tone shrink-0" />;
  if (b === "must_test") return <TriangleAlert aria-hidden style={style} className="ll-tone shrink-0" />;
  if (b === "safe") return <CircleCheck aria-hidden style={style} className="ll-tone shrink-0" />;
  return ( // the same yellow diamond the Schematic map draws on unresolved calls
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden className="shrink-0">
      <polygon points="9,1 17,9 9,17 1,9" style={{ fill: "var(--sx-flag, var(--ll-raised))", stroke: "var(--ll-text)", strokeWidth: 1.4 }} />
      <text x="9" y="12.5" textAnchor="middle" style={{ fill: "var(--sx-flag-ink, var(--ll-text))", fontSize: 10, fontWeight: 700 }}>?</text>
    </svg>
  );
}

/** The top bar: real counts per bucket, a traffic strip, and the real share of certain links. */
export function ActionBar() {
  const result = useImpact((s) => s.result);
  const status = useImpact((s) => s.status);
  const plan = result?.actions ?? null;
  const show = useActionFocus((s) => s.show);
  if (!plan) {
    const msg = status === "running" ? "Working out the action plan…" : status === "cancelled" ? "Stopped before the action plan was ready." : "";
    return msg ? <div className="shrink-0 border-b border-line px-4 py-2 text-[12px] text-muted" role="status">{msg}</div> : null;
  }
  const counts = bucketCounts(plan);
  const shares = stripShares(plan);
  return (
    <div className="shrink-0 border-b border-line px-4 pb-2 pt-2.5" data-testid="action-bar">
      <div role="group" aria-label={`Action plan: ${planText(plan)}`} className="flex flex-wrap items-center gap-x-5 gap-y-1">
        {BUCKETS.map((b) => (
          <button key={b} type="button" onClick={() => show(b)} title={`${BUCKET_TEXT[b].label}: ${plan.rules[b] ?? ""} Click to see the list.`}
            className="flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-raised" aria-label={`${counts[b]} ${BUCKET_TEXT[b].label}. Show the list`}>
            <BucketMark b={b} />
            <span className="ll-tone font-mono text-[20px] font-semibold leading-none" style={tone(counts[b] ? b : null)}>{counts[b]}</span>
            <span className="text-[12px]">{BUCKET_TEXT[b].label}</span>
          </button>
        ))}
        {plan.tier && <TierBadge t={plan.tier} onClick={() => show("tier")} />}
        <span className="ml-auto flex items-center gap-2 text-[12px] text-muted" title={`${plan.certainLinks} of ${plan.totalLinks} links were read directly from code. The rest were inferred or couldn't be resolved.`}>
          <Gauge pct={plan.confidencePct} />
          {plan.totalLinks ? <span><b className="text-ink">{plan.confidencePct}%</b> of {plan.totalLinks} links certain</span> : <span>No links yet</span>}
        </span>
      </div>
      <div className="mt-1.5 flex h-1.5 w-full gap-px overflow-hidden" aria-hidden>
        {BUCKETS.filter((b) => shares[b] > 0).map((b) => (
          <span key={b} className={`ll-grow h-full ${b === "manual_audit" ? "ll-dotted-fill" : ""}`}
            style={b === "manual_audit" ? { width: `${shares[b] * 100}%` } : { width: `${shares[b] * 100}%`, background: BUCKET_COLOR[b] }} />
        ))}
      </div>
    </div>
  );
}

/** Three steps, filled up to the tier: the level reads by shape as well as by colour. */
function TierMark({ level }: { level: ApprovalTier["level"] }) {
  return (
    <svg width={16} height={14} viewBox="0 0 16 14" aria-hidden className="shrink-0">
      {[1, 2, 3].map((i) => (
        <rect key={i} x={(i - 1) * 5.5} y={14 - i * 4.5} width={4} height={i * 4.5} rx={0.8}
          style={{ fill: i <= level ? "var(--tone)" : "none", stroke: "var(--tone)", strokeWidth: 1 }} />
      ))}
    </svg>
  );
}

/** "▮▮▮ Tier 3 · Change board": who has to sign the change off (D-077). */
function TierBadge({ t, onClick }: { t: ApprovalTier; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} data-testid="tier-badge"
      style={{ "--tone": TIER_COLOR[t.level] } as CSSProperties}
      title={`${t.name}: ${t.reasons.join(" ")} Click to see why.`}
      aria-label={`Approval ${tierText(t)}, ${t.name.toLowerCase()}. Show why`}
      className="flex items-center gap-1.5 rounded-full border-[1.5px] border-[color:var(--tone)] px-2.5 py-0.5 text-[12px] hover:bg-raised">
      <TierMark level={t.level} />
      <span className="ll-tone font-semibold">Tier {t.level}</span>
      <span>· {t.approver}</span>
    </button>
  );
}

/** The tier with every reason that applies, above the four buckets. */
function TierCard({ t }: { t: ApprovalTier }) {
  return (
    <div className="border border-line border-l-4 bg-raised/60 px-3.5 py-2.5" style={{ "--tone": TIER_COLOR[t.level], borderLeftColor: "var(--tone)" } as CSSProperties}>
      <p className="flex flex-wrap items-center gap-2 text-[13px]">
        <TierMark level={t.level} />
        <span className="ll-tone font-semibold">Tier {t.level} · {t.name}</span>
        <span className="text-muted">needs: <b className="text-ink">{t.approver}</b></span>
      </p>
      <ul className="ml-6 mt-1.5 grid list-disc gap-1 text-[12px] text-muted">
        {t.reasons.map((r) => <li key={r}>{r}</li>)}
      </ul>
    </div>
  );
}

/** A small ring that fills with the share of certain links. */
function Gauge({ pct }: { pct: number }) {
  const r = 7, c = 2 * Math.PI * r;
  return (
    <svg width={18} height={18} viewBox="0 0 18 18" aria-hidden>
      <circle cx={9} cy={9} r={r} style={{ fill: "none", stroke: "var(--ll-border)", strokeWidth: 3 }} />
      <circle cx={9} cy={9} r={r} transform="rotate(-90 9 9)"
        style={{ fill: "none", stroke: "var(--ll-text)", strokeWidth: 3, strokeDasharray: `${(pct / 100) * c} ${c}` }} />
    </svg>
  );
}

/** The four buckets as folding sections, each with its rule and its items. */
export function ActionBuckets({ hideEmptySafe = false }: { hideEmptySafe?: boolean } = {}) {
  const result = useImpact((s) => s.result);
  const status = useImpact((s) => s.status);
  const focus = useActionFocus((s) => s.n);
  const target = useActionFocus((s) => s.bucket);
  const [open, setOpen] = useState<Record<ActionBucket, boolean>>({ must_change: true, must_test: true, safe: true, manual_audit: true });
  const refs = useRef<Partial<Record<Focus, HTMLElement | null>>>({});
  useEffect(() => {
    if (!target || !focus) return;
    if (target !== "tier") setOpen((o) => ({ ...o, [target]: true }));
    // Wait a frame so the section exists (the tab may have only just opened).
    requestAnimationFrame(() => refs.current[target]?.scrollIntoView({ block: "start", behavior: "smooth" }));
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  const plan = result?.actions;
  if (!plan)
    return <p className="text-muted">{status === "running" ? "Working out the action plan…" : status === "cancelled" ? "Stopped before the action plan arrived. Run it again to see it." : "Nothing here."}</p>;
  const visibleBuckets = hideEmptySafe
    ? BUCKETS.filter((b) => b !== "manual_audit" && (b !== "safe" || itemsIn(plan, "safe").length > 0))
    : BUCKETS;
  return (
    <div className="grid gap-4">
      {plan.tier && (
        <section ref={(el) => { refs.current.tier = el; }} aria-label="Approval tier" className="scroll-mt-2">
          <TierCard t={plan.tier} />
        </section>
      )}
      {visibleBuckets.map((b) => {
        const list = itemsIn(plan, b);
        return (
          <section key={b} ref={(el) => { refs.current[b] = el; }} aria-labelledby={`bucket-${b}`} className="scroll-mt-2">
            <h3>
              <button type="button" id={`bucket-${b}`} aria-expanded={open[b]} onClick={() => setOpen((o) => ({ ...o, [b]: !o[b] }))}
                className={`flex w-full items-center gap-2 border-l-4 bg-raised/40 px-2.5 py-1.5 text-left hover:bg-raised ${b === "manual_audit" ? "border-dotted" : ""}`}
                style={{ borderColor: b === "manual_audit" ? "var(--ll-text)" : BUCKET_COLOR[b] }}>
                {open[b] ? <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden />}
                <BucketMark b={b} />
                <span className={`text-[13px] font-semibold ${list.length ? "ll-tone" : ""}`} style={list.length ? tone(b) : undefined}>{BUCKET_TEXT[b].label}</span>
                <span className="rounded-full bg-raised px-2 py-0.5 font-mono text-[11.5px]">{list.length}</span>
                <span className="min-w-0 truncate text-[12px] text-muted" title={plan.rules[b]}>{plan.rules[b]}</span>
              </button>
            </h3>
            {open[b] && (list.length ? (
              <ul className="ml-3 mt-1.5">{list.map((i) => <Row key={`${b}:${i.id}`} i={i} />)}</ul>
            ) : (
              <p className="ml-6 mt-1.5 text-[12px] text-muted">{BUCKET_TEXT[b].empty}</p>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function Row({ i }: { i: ActionItem }) {
  const role = useSession((s) => s.role) ?? "architect";
  const kind = i.label === "Unknown" ? "unresolved call" : namesFor(i.label as Parameters<typeof namesFor>[0], role).primary;
  return (
    <li>
      <button type="button" onClick={() => pick(i.id)}
        className="grid w-full grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto] items-baseline gap-3 border-t border-line px-2 py-2 text-left text-[13px] hover:bg-raised">
        <span className="flex min-w-0 flex-wrap items-baseline gap-1.5">
          <span className="truncate font-mono font-semibold">{i.name}</span>
          <Tech>{kind}</Tech>
          {i.riskScore !== null && <span className="text-[11.5px] text-muted">risk {i.riskScore}</span>}
          {i.confidence === "inferred" && <span className="text-[11.5px] text-warn">inferred</span>}
        </span>
        <span className="text-[12px] text-muted">{i.reason}</span>
        <span className="whitespace-nowrap font-mono text-[11.5px] text-muted">{i.evidence[0] ?? ""}{i.evidence.length > 1 ? ` +${i.evidence.length - 1}` : ""}</span>
      </button>
    </li>
  );
}
