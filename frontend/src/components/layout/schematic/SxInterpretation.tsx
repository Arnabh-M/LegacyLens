import { AlertTriangle, ChevronDown, ChevronUp, Loader2, Play, X } from "lucide-react";
import { useEffect, useState } from "react";

import type { AskResponse } from "../../../api/types";
import { useAsk } from "../../../store/ask";
import { useImpact } from "../../../store/impact";
import { useTour } from "../../../store/tour";
import { SHORT_WINDOW } from "../../ask/InterpretationCard";
import { useSession } from "../../../store/session";
import { useUiLayout } from "../../../store/uiLayout";
import { isRewrite } from "../../explain/evidence";
import { homeOf } from "../../role/home";
import { waitingReason } from "../../ask/answer";
import { CypherPanel } from "../../ask/CypherPanel";
import { Alternative, EntityChip } from "../../ask/EntityChip";
import { ParamEditor } from "../../ask/ParamEditor";

/**
 * The interpretation strip under the top bar (GRAPH_UI_PROMPT §8): READ AS + what we understood +
 * the matched entities + where the query came from + Show Cypher + Edit. Same data and actions as the
 * classic interpretation card; it only shows while a question is open, and folds to one line.
 */
export function SxInterpretation() {
  const card = useAsk((s) => s.card);
  const status = useAsk((s) => s.status);
  const error = useAsk((s) => s.error);
  const question = useAsk((s) => s.question);
  const close = useAsk((s) => s.close);
  const run = useAsk((s) => s.run);
  const folded = useUiLayout((s) => s.interpFolded);
  const setFolded = useUiLayout((s) => s.setInterpFolded);
  const role = useSession((s) => s.role) ?? "architect";
  const [showCypher, setShowCypher] = useState(false);
  const [editing, setEditing] = useState(false);
  // Short windows (D-073): once the result is in, fold to one line so the drawing has room.
  const impactDone = useImpact((s) => s.params === null || s.status !== "running");
  const touring = useTour((s) => s.step !== null);
  useEffect(() => {
    if (status === "done" && impactDone && !touring && window.innerHeight < SHORT_WINDOW) setFolded(true);
  }, [status, impactDone, touring]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setShowCypher(homeOf(role).cypherOpen || card?.source === "llm"); setEditing(false); }, [card?.queryToken, card?.question]); // eslint-disable-line react-hooks/exhaustive-deps
  if (status === "idle") return null;

  const running = status === "running";
  const wait = card ? waitingReason(card) : null;
  const details = card && !folded && (card.ambiguities.length > 0 || card.message || card.checks.length > 0 || card.suggestions.length > 0 || editing || showCypher);

  return (
    <section aria-label="What we understood" aria-live="polite" data-tour="card"
      className="sx-in-fade relative z-20 shrink-0 border-b border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)]">
      <div className="flex min-h-[48px] items-center gap-3.5 px-4 py-2">
        <span className="sx-label shrink-0">Read as</span>
        {status === "asking" && <span className="flex items-center gap-2 text-[13px] text-[var(--sx-ink-muted)]"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Understanding “{question}”…</span>}
        {status === "error" && <span className="flex items-center gap-2 text-[13px] text-[var(--sx-downstream)]"><AlertTriangle className="h-4 w-4" aria-hidden /> {error}</span>}
        {card && status !== "asking" && (
          <>
            <span className={`min-w-0 flex-1 text-[13px] leading-snug ${folded ? "truncate" : "line-clamp-2"}`} title={`You asked “${question}”`}>{card.interpretation}</span>
            {!folded && card.matchedEntities.length > 0 && (
              <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                {card.matchedEntities.map((e) => <EntityChip key={`${e.text}-${e.id}`} entity={e} />)}
              </span>
            )}
            <SourceBadge card={card} />
            {card.source !== "none" && (
              <>
                {wait && <span className="hidden text-[12px] text-[var(--sx-ink-muted)] 2xl:inline">{wait}</span>}
                <button type="button" className="sx-btn" data-tone={card.autoRun && !wait ? undefined : "solid"} disabled={!card.queryToken || running} onClick={() => void run()}>
                  {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Play className="h-3.5 w-3.5" aria-hidden />} {running ? "Running…" : "Run"}
                </button>
                <button type="button" className="sx-link" aria-expanded={showCypher} onClick={() => { setShowCypher(!showCypher); setFolded(false); }}>{showCypher ? "Hide Cypher" : "Show Cypher"}</button>
                <button type="button" className="sx-link disabled:opacity-50" aria-expanded={editing} disabled={!card.queryToken || card.paramSpec.length === 0}
                  title={card.source === "llm" ? "AI-written queries can't be edited: ask again in other words" : undefined}
                  onClick={() => { setEditing(!editing); setFolded(false); }}>Edit</button>
              </>
            )}
          </>
        )}
        <span className="flex shrink-0 items-center">
          <button type="button" className="sx-icon-btn" aria-expanded={!folded} aria-label={folded ? "Show the whole strip" : "Fold to one line"} onClick={() => setFolded(!folded)}>
            {folded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </button>
          <button type="button" className="sx-icon-btn" aria-label="Close the question and go back to the map" onClick={close}><X className="h-4 w-4" /></button>
        </span>
      </div>
      {details && card && <Details card={card} editing={editing} showCypher={showCypher} onApplied={() => setEditing(false)} />}
    </section>
  );
}

function SourceBadge({ card }: { card: AskResponse }) {
  const text = card.source === "template" ? `TEMPLATE · ${(card.title ?? card.intent ?? "").toUpperCase()}${card.routedBy === "ai" ? " · PICKED BY AI" : ""}`
    : card.source === "llm" ? `AI-WRITTEN${card.model ? ` · ${card.model.toUpperCase()}` : ""} · CHECK BEFORE RUNNING` : "NO VETTED QUESTION YET";
  const tone = card.source === "template" ? "var(--sx-brand-text)" : "var(--sx-downstream)";
  return (
    <span className="sx-mono max-w-[340px] shrink-0 truncate border px-1.5 py-0.5 text-[10px] tracking-[0.08em]" style={{ borderColor: tone, color: tone }}
      title={card.source === "template" ? `Matched the vetted question “${card.title}” (${Math.round(card.confidence * 100)}% sure)` : "Written by an LLM. It passed the safety checks; it never runs by itself."}>
      {text}
    </span>
  );
}

function Details({ card, editing, showCypher, onApplied }: { card: AskResponse; editing: boolean; showCypher: boolean; onApplied: () => void }) {
  const status = useAsk((s) => s.status);
  const run = useAsk((s) => s.run);
  const ask = useAsk((s) => s.ask);
  const pick = useAsk((s) => s.pick);
  return (
    <div className="grid max-h-[40vh] gap-2 overflow-y-auto border-t border-[var(--sx-hairline)] px-4 py-2.5 text-[13px]">
      {card.ambiguities.map((a) => (
        <div key={a.text} className="border border-[var(--sx-ink)] bg-[var(--sx-flag-tint)] p-2.5">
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
