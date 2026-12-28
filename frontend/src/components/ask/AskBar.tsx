import { CornerDownLeft, Loader2, Sparkles } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { useAsk } from "../../store/ask";
import { useGraph } from "../../store/graph";
import { Kbd } from "../ui/TypeBadge";
import { SYNTHETIC_EXAMPLES, examplesForNodes } from "./askExamples";

export const ASK_ID = "ll-ask";

/** The six demo questions (BUILD_PLAN §15): each routes to a vetted template. */
export const EXAMPLES = SYNTHETIC_EXAMPLES;

/** Ask in plain English (top bar). Enter asks; on focus it offers example questions. */
export function AskBar() {
  const question = useAsk((s) => s.question);
  const status = useAsk((s) => s.status);
  const ask = useAsk((s) => s.ask);
  const nodes = useGraph((s) => s.view.nodes);
  const examples = useMemo(() => examplesForNodes(nodes), [nodes]);
  const [text, setText] = useState(question);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(-1);
  const wrap = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const leaveTimer = useRef<number | null>(null);
  const listId = useId();
  const busy = status === "asking" || status === "running";

  useEffect(() => setText(question), [question]); // a suggestion or a pick asked something new
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    };
  }, []);

  const enter = () => {
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
    setHovered(true);
  };
  const leave = () => {
    if (leaveTimer.current !== null) window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => setHovered(false), 220);
  };

  const submit = (q: string) => {
    setOpen(false);
    setText(q);
    inputRef.current?.blur();
    void ask(q);
  };
  const showExamples = open && !text.trim();
  const expanded = hovered || focused || text.trim().length > 0 || open;

  const onKey = (e: React.KeyboardEvent) => {
    if (showExamples && e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, examples.length - 1)); }
    else if (showExamples && e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const example = showExamples ? examples[active] : undefined;
      if (example) submit(example);
      else if (text.trim().length >= 2) submit(text);
    } else if (e.key === "Escape") { setOpen(false); setHovered(false); inputRef.current?.blur(); }
  };

  return (
    <div
      ref={wrap}
      data-tour="ask"
      onMouseEnter={enter}
      onMouseLeave={leave}
      title={expanded ? undefined : "Ask a question (A)"}
      className={`relative min-w-0 shrink transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        expanded ? "w-[390px] max-w-full" : "w-[86px]"
      }`}
    >
      <div
        onClick={() => inputRef.current?.focus()}
        className={`flex h-[38px] items-center rounded-[10px] border border-line bg-raised focus-within:border-accent focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--ll-accent)_25%,transparent)] ${
          expanded ? "gap-2.5 px-3" : "cursor-pointer justify-center gap-1.5 px-2.5"
        }`}
      >
        {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-accent-text" aria-hidden /> : <Sparkles className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />}
        {!expanded && <span className="text-xs font-semibold text-ink">Ask</span>}
        <input
          ref={inputRef}
          id={ASK_ID}
          value={text}
          placeholder={`Ask: “${examples[0]}”`}
          aria-label="Ask a question in plain English"
          role="combobox"
          aria-expanded={showExamples}
          aria-controls={listId}
          aria-activedescendant={showExamples && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => { setText(e.target.value); setActive(-1); }}
          onFocus={() => { setFocused(true); setOpen(true); }}
          onBlur={() => setFocused(false)}
          onKeyDown={onKey}
          className={`h-full bg-transparent text-ink outline-none placeholder:text-muted ${
            expanded ? "min-w-0 flex-1 opacity-100" : "w-0 min-w-0 opacity-0 pointer-events-none"
          }`}
          style={{ outline: "none" }}
        />
        {expanded && (text.trim() ? <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-muted"><CornerDownLeft className="h-3.5 w-3.5" aria-hidden /> to ask</span> : <Kbd>A</Kbd>)}
      </div>
      {showExamples && (
        <div className="ll-panel ll-enter absolute left-0 top-11 z-[60] w-[420px] max-w-[calc(100vw-2rem)] p-1.5">
          <p className="px-3 pb-1 pt-2 text-xs font-semibold text-muted">Try asking (each one uses a vetted query you can inspect)</p>
          <ul id={listId} role="listbox" aria-label="Example questions">
            {examples.map((q, i) => (
              <li key={q} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); submit(q); }}
                className={`cursor-pointer rounded-lg px-3 py-2 text-[13px] ${i === active ? "bg-raised" : ""}`}>{q}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
