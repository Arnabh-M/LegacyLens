import { AlertTriangle, ChevronDown, ChevronUp, Loader2, Play, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { AskResponse } from "../../../api/types";
import { useAsk } from "../../../store/ask";
import { useSession } from "../../../store/session";
import { isRewrite } from "../../explain/evidence";
import { homeOf } from "../../role/home";
import { waitingReason } from "../../ask/answer";
import { CypherPanel } from "../../ask/CypherPanel";
import { Alternative, EntityChip } from "../../ask/EntityChip";
import { ParamEditor } from "../../ask/ParamEditor";

/**
 * Compact 1-line interpretation strip: leads with a single-line summary and reveals
 * the full interpretation, Cypher, and parameter/run controls behind "Inspect query ▾".
 */
export function SxInterpretation() {
  const card = useAsk((s) => s.card);
  const status = useAsk((s) => s.status);
  const error = useAsk((s) => s.error);
  const question = useAsk((s) => s.question);
  const close = useAsk((s) => s.close);
  const role = useSession((s) => s.role) ?? "architect";
  const [inspect, setInspect] = useState(false);
  const [showCypher, setShowCypher] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    const mustInspect = Boolean(card && (card.ambiguities.length > 0 || card.source === "none" || !card.autoRun));
    setInspect(mustInspect);
    setShowCypher(homeOf(role).cypherOpen || card?.source === "llm");
    setEditing(false);
  }, [card?.queryToken, card?.question]); // eslint-disable-line react-hooks/exhaustive-deps

  if (status === "idle") return null;

  const running = status === "running";
  const wait = card ? waitingReason(card) : null;
  const hasDetails = Boolean(card && (inspect || card.ambiguities.length > 0));

  return (
    <section
      aria-label="What we understood"
      aria-live="polite"
      data-tour="card"
      className="sx-in-fade pointer-events-auto absolute left-1/2 top-3 z-[25] w-[min(760px,calc(100%-32px))] -translate-x-1/2 overflow-hidden rounded-xl border border-[var(--sx-hairline)] bg-[var(--sx-surface)]/92 shadow-xl backdrop-blur-md"
    >
      <div className="flex h-10 items-center gap-2.5 px-3.5">
        <span className="sx-label shrink-0">Answer</span>
        {status === "asking" && (
          <span className="flex min-w-0 flex-1 items-center gap-2 truncate text-[13px] text-[var(--sx-ink-muted)]">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
            <span className="truncate">Understanding “{question}”…</span>
          </span>
        )}
        {status === "error" && (
          <span className="flex min-w-0 flex-1 items-center gap-2 truncate text-[13px] text-[var(--sx-downstream)]">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span className="truncate">{error}</span>
          </span>
        )}
        {card && status !== "asking" && (
          <>
            <span className="min-w-0 flex-1 truncate text-[13px] leading-snug text-[var(--sx-ink)]" title={`${card.interpretation} — You asked “${question}”`}>
              {card.interpretation}
            </span>
            {running && (
              <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] text-[var(--sx-ink-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Running…
              </span>
            )}
            <button
              type="button"
              aria-expanded={inspect}
              onClick={() => setInspect((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium text-[var(--sx-ink-muted)] hover:bg-[var(--sx-surface)] hover:text-[var(--sx-ink)]"
            >
              <span>Inspect query</span>
              {inspect ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
            </button>
          </>
        )}
        <button type="button" className="sx-icon-btn shrink-0" aria-label="Close the question and go back to the map" onClick={close}>
          <X className="h-4 w-4" />
        </button>
      </div>
      {hasDetails && card && (
        <Details
          card={card}
          wait={wait}
          editing={editing}
          showCypher={showCypher}
          onToggleCypher={() => setShowCypher((v) => !v)}
          onToggleEdit={() => setEditing((v) => !v)}
          onApplied={() => setEditing(false)}
        />
      )}
    </section>
  );
}

function SourceBadge({ card }: { card: AskResponse }) {
  const text = card.source === "template" ? `TEMPLATE · ${(card.title ?? card.intent ?? "").toUpperCase()}${card.routedBy === "ai" ? " · PICKED BY AI" : ""}`
    : card.source === "llm" ? `AI-WRITTEN${card.model ? ` · ${card.model.toUpperCase()}` : ""} · CHECK BEFORE RUNNING` : "NO VETTED QUESTION YET";
  const tone = card.source === "template" ? "var(--sx-brand-text)" : "var(--sx-downstream)";
  return (
    <span className="sx-mono max-w-[340px] shrink-0 truncate rounded border px-2 py-0.5 text-[11px] tracking-[0.04em]" style={{ borderColor: tone, color: tone }}
      title={card.source === "template" ? `Matched the vetted question “${card.title}” (${Math.round(card.confidence * 100)}% sure)` : "Written by an LLM. It passed the safety checks; it never runs by itself."}>
      {text}
    </span>
  );
}

function Details({ card, wait, editing, showCypher, onToggleCypher, onToggleEdit, onApplied }: {
  card: AskResponse; wait: string | null; editing: boolean; showCypher: boolean;
  onToggleCypher: () => void; onToggleEdit: () => void; onApplied: () => void;
}) {
  const status = useAsk((s) => s.status);
  const run = useAsk((s) => s.run);
  const ask = useAsk((s) => s.ask);
  const pick = useAsk((s) => s.pick);
  const showRun = card.source !== "none" && (!card.autoRun || Boolean(wait) || editing);
  return (
    <div className="grid max-h-[40vh] gap-2.5 overflow-y-auto border-t border-[var(--sx-line-subtle)] px-4 py-3 text-[13px]">
      <p className="text-[13px] leading-relaxed text-[var(--sx-ink)]">{card.interpretation}</p>
      <div className="flex flex-wrap items-center gap-2">
        <SourceBadge card={card} />
        {card.matchedEntities.length > 0 && (
          <span className="flex flex-wrap items-center gap-1.5">
            {card.matchedEntities.map((e) => <EntityChip key={`${e.text}-${e.id}`} entity={e} />)}
          </span>
        )}
        {card.source !== "none" && (
          <span className="ml-auto flex items-center gap-3">
            {wait && <span className="text-[12px] text-[var(--sx-ink-muted)]">{wait}</span>}
            {showRun && (
              <button type="button" className="sx-btn" data-tone="solid" disabled={!card.queryToken || status === "running"} onClick={() => void run()}>
                {status === "running" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />} {status === "running" ? "Running…" : "Run"}
              </button>
            )}
            <button type="button" className="sx-link" aria-expanded={showCypher} onClick={onToggleCypher}>
              {showCypher ? "Hide Cypher" : "Show Cypher"}
            </button>
            <button type="button" className="sx-link disabled:opacity-50" aria-expanded={editing} disabled={!card.queryToken || card.paramSpec.length === 0}
              title={card.source === "llm" ? "AI-written queries can't be edited: ask again in other words" : undefined}
              onClick={onToggleEdit}>Edit params</button>
          </span>
        )}
      </div>
      {card.ambiguities.map((a) => (
        <div key={a.text} className="rounded-md border border-[var(--sx-hairline)] bg-[var(--sx-flag-tint)] p-2.5">
          <p className="font-semibold">“{a.text}” fits {a.options.length} things. Which one did you mean?</p>
          <ul className="mt-2 grid max-h-[160px] grid-cols-2 gap-1.5 overflow-y-auto">
            {a.options.map((o) => <Alternative key={o.id} option={o} onPick={() => void pick(a.text, o.id)} />)}
          </ul>
        </div>
      ))}
      {card.message && <p className="text-[var(--sx-ink-muted)]">{card.message}</p>}
      {card.checks.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px]" aria-label="Safety checks">
          <span className="sx-label">Safety checks</span>
          {card.checks.map((c) => <span key={c} className={isRewrite(c) ? "text-[var(--sx-upstream)]" : "text-[var(--sx-ink-muted)]"}>{isRewrite(c) ? c : `${c} ✓`}</span>)}
        </p>
      )}
      {card.suggestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {card.suggestions.map((s) => <button key={s} type="button" className="sx-btn h-7 font-normal" onClick={() => void ask(s)}>{s}</button>)}
        </div>
      )}
      {editing && card.queryToken && (
        <ParamEditor key={card.queryToken} spec={card.paramSpec} busy={status === "running"} onApply={(edits) => { onApplied(); void run(edits); }} />
      )}
      {showCypher && card.cypher && <CypherPanel cypher={card.cypher} params={card.params} />}
    </div>
  );
}
