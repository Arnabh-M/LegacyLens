import { AlertTriangle, BadgeCheck, Bot, ChevronDown, ChevronUp, Code2, Loader2, Play, ShieldCheck, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { AskResponse } from "../../api/types";
import { useAsk } from "../../store/ask";
import { useImpact } from "../../store/impact";
import { useLens } from "../../store/lens";
import { useSession } from "../../store/session";
import { useTour } from "../../store/tour";
import { isRewrite } from "../explain/evidence";
import { homeOf } from "../role/home";
import { Button } from "../ui/Button";
import { waitingReason } from "./answer";
import { CypherPanel } from "./CypherPanel";
import { Alternative, EntityChip } from "./EntityChip";
import { ParamEditor } from "./ParamEditor";

/**
 * The interpretation card (BUILD_PLAN §3, §13.3): what we understood, which things we matched,
 * and the exact query, shown before (and above) the results. Nothing runs that isn't on it.
 */
/** Below this window height the card folds itself once the result has arrived. */
export const SHORT_WINDOW = 760;

export function InterpretationCard({ left, right, onHeight }: { left: number; right: number; onHeight: (h: number) => void }) {
  const card = useAsk((s) => s.card);
  const status = useAsk((s) => s.status);
  const error = useAsk((s) => s.error);
  const question = useAsk((s) => s.question);
  const close = useAsk((s) => s.close);
  const [folded, setFolded] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => onHeight(el.offsetHeight));
    ro.observe(el);
    return () => { ro.disconnect(); onHeight(0); };
  }, [onHeight]);
  useEffect(() => setFolded(false), [question]);
  // Another lens needs the height: fold to the header line (the user can unfold it).
  const inLens = useLens((s) => s.lens !== "graph");
  useEffect(() => { if (inLens) setFolded(true); }, [inLens]);
  // Short windows (D-073): once the result is in, fold to the header line so the map has room.
  // Not during the tour, which points at the card.
  const impactDone = useImpact((s) => s.params === null || s.status !== "running");
  const touring = useTour((s) => s.step !== null);
  useEffect(() => {
    if (status === "done" && impactDone && !touring && window.innerHeight < SHORT_WINDOW) setFolded(true);
  }, [status, impactDone, touring]);

  return (
    <section ref={ref} aria-label="What we understood" aria-live="polite" data-tour="card"
      className="ll-panel ll-enter absolute top-4 z-30 mx-auto max-w-[820px] overflow-visible"
      style={{ left, right }}>
      <header className="flex items-center gap-2.5 px-4 py-2.5">
        <Sparkles className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
        <p className="min-w-0 truncate text-[13px]"><span className="text-muted">You asked </span><span className="font-semibold">“{question}”</span></p>
        {card && <SourceBadge card={card} />}
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button size="sm" tone="ghost" onClick={() => setFolded(!folded)} aria-expanded={!folded}
            aria-label={folded ? "Show the card" : "Fold the card"}>{folded ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}</Button>
          <Button size="sm" tone="ghost" onClick={close} aria-label="Close the question and go back to the map"><X className="h-4 w-4" /></Button>
        </div>
      </header>
      {!folded && (
        <div className="border-t border-line px-4 pb-3 pt-2.5">
          {status === "asking" && <p className="flex items-center gap-2 text-[13px] text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Understanding your question…</p>}
          {status === "error" && <p className="flex items-center gap-2 text-[13px] text-danger"><AlertTriangle className="h-4 w-4" /> {error}</p>}
          {card && status !== "asking" && <Body key={card.queryToken ?? card.question} card={card} />}
        </div>
      )}
    </section>
  );
}

function SourceBadge({ card }: { card: AskResponse }) {
  if (card.source === "template")
    return <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs font-semibold text-ok"
      title={card.routedBy === "ai" ? `${card.model ?? "The AI"} matched your question to the vetted question “${card.title}”` : `Matched the vetted question “${card.title}” (${Math.round(card.confidence * 100)}% sure)`}>
      <BadgeCheck className="h-3.5 w-3.5" /> Vetted template{card.routedBy === "ai" ? " · picked by AI" : ""}</span>;
  if (card.source === "llm")
    return <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-warn/70 px-2 py-0.5 text-xs font-semibold text-warn"
      title={`Written by ${card.model ?? "an LLM"}. It passed the safety checks; it never runs by itself.`}><Bot className="h-3.5 w-3.5" /> AI-written · check before running</span>;
  return <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-0.5 text-xs font-semibold text-warn">No vetted question yet</span>;
}

function Body({ card }: { card: AskResponse }) {
  const role = useSession((s) => s.role) ?? "architect";
  const status = useAsk((s) => s.status);
  const run = useAsk((s) => s.run);
  const ask = useAsk((s) => s.ask);
  const pick = useAsk((s) => s.pick);
  const [showCypher, setShowCypher] = useState(homeOf(role).cypherOpen || card.source === "llm");
  const [editing, setEditing] = useState(false);
  const running = status === "running";
  const wait = waitingReason(card);

  return (
    <>
      <p className="text-[14px] leading-relaxed">{card.interpretation}</p>
      {card.matchedEntities.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted">Matched</span>
          {card.matchedEntities.map((e) => <EntityChip key={`${e.text}-${e.id}`} entity={e} />)}
        </div>
      )}
      {card.ambiguities.map((a) => (
        <div key={a.text} className="mt-3 rounded-[10px] border border-warn/60 bg-raised/50 p-3">
          <p className="text-[13px] font-semibold">“{a.text}” fits {a.options.length} things. Which one did you mean?</p>
          <ul className="mt-2 grid max-h-[180px] grid-cols-2 gap-1.5 overflow-y-auto">
            {a.options.map((o) => <Alternative key={o.id} option={o} onPick={() => void pick(a.text, o.id)} />)}
          </ul>
        </div>
      ))}
      {card.message && <p className="mt-2 text-[13px] text-muted">{card.message}</p>}
      {card.checks.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" aria-label="Safety checks">
          <span className="flex items-center gap-1 font-semibold text-ok"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Safety checks</span>
          {card.checks.map((c) => <span key={c} className={isRewrite(c) ? "text-info" : "text-muted"}>{isRewrite(c) ? c : `${c} ✓`}</span>)}
        </p>
      )}
      {card.suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {card.suggestions.map((s) => (
            <button key={s} type="button" onClick={() => void ask(s)}
              className="rounded-full border border-line bg-raised px-2.5 py-1 text-[13px] hover:border-accent">{s}</button>
          ))}
        </div>
      )}
      {card.source !== "none" && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" tone="primary" disabled={!card.queryToken || running} onClick={() => void run()}>
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} {running ? "Running…" : "Run"}
          </Button>
          <Button size="sm" onClick={() => setEditing(!editing)} aria-expanded={editing} disabled={!card.queryToken || card.paramSpec.length === 0}
            title={card.source === "llm" ? "AI-written queries can't be edited: ask again in other words" : undefined}>
            <SlidersHorizontal className="h-4 w-4" /> Edit
          </Button>
          <Button size="sm" tone="ghost" onClick={() => setShowCypher(!showCypher)} aria-expanded={showCypher}>
            <Code2 className="h-4 w-4" /> {showCypher ? "Hide Cypher" : "Show Cypher"}
          </Button>
          {wait && <span className="text-[13px] text-muted">{wait}</span>}
        </div>
      )}
      {editing && card.queryToken && (
        <ParamEditor key={card.queryToken} spec={card.paramSpec} busy={running}
          onApply={(edits) => { setEditing(false); void run(edits); }} />
      )}
      {showCypher && card.cypher && <CypherPanel cypher={card.cypher} params={card.params} />}
    </>
  );
}
