import { CornerDownLeft, Loader2, Sparkles } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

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
  const [editW, setEditW] = useState(560);
  const wrap = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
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
  const expanded = hovered || focused || text.trim().length > 0;
  const editing = focused;

  // Auto-grow: while editing the box grows with the text (up to ~9 lines, then scrolls).
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = editing ? `${Math.min(el.scrollHeight, 216)}px` : "22px";
  }, [text, editing, expanded]);

  // The card floats over the top bar, so cap its width to the room left on screen.
  const startEditing = () => {
    const left = wrap.current?.getBoundingClientRect().left ?? 0;
    setEditW(Math.max(390, Math.min(680, window.innerWidth - left - 16)));
    setFocused(true);
    setOpen(true);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (showExamples && e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, examples.length - 1)); }
    else if (showExamples && e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      const example = showExamples ? examples[active] : undefined;
      if (example) submit(example);
      else if (text.trim().length >= 2) submit(text);
    } else if (e.key === "Escape") { setOpen(false); setHovered(false); inputRef.current?.blur(); }
  };

  const canAsk = text.trim().length >= 2 && !busy;

  return (
    <div
      ref={wrap}
      data-tour="ask"
      onMouseEnter={enter}
      onMouseLeave={leave}
      title={expanded ? undefined : "Ask a question (A)"}
      className={`relative h-[38px] min-w-0 shrink transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        expanded ? "w-[390px] max-w-full" : "w-[86px]"
      }`}
    >
      {/* The card is absolutely positioned: it can grow taller and wider than the slot without pushing the top bar. */}
      <div
        className={`absolute left-0 top-0 ${editing ? "z-[70]" : "z-10 w-full"}`}
        style={editing ? { width: editW } : undefined}
      >
        <div
          onClick={() => inputRef.current?.focus()}
          className={`flex min-h-[38px] flex-wrap rounded-[10px] border bg-raised transition-shadow ${
            editing
              ? "items-start gap-x-2.5 gap-y-1.5 border-accent px-3 pb-2 pt-[7px] shadow-[0_10px_30px_rgba(0,0,0,0.35),0_0_0_3px_color-mix(in_srgb,var(--ll-accent)_25%,transparent)]"
              : expanded
                ? "items-center gap-2.5 border-line px-3"
                : "cursor-pointer items-center justify-center gap-1.5 border-line px-2.5"
          }`}
        >
          <span className={`flex h-[22px] shrink-0 items-center ${editing ? "" : "h-[36px]"}`}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin text-accent-text" aria-hidden /> : <Sparkles className="h-4 w-4 text-accent-text" aria-hidden />}
          </span>
          {!expanded && <span className="text-xs font-semibold text-ink">Ask</span>}
          <textarea
            ref={inputRef}
            id={ASK_ID}
            rows={1}
            value={text}
            placeholder={`Ask: “${examples[0]}”`}
            aria-label="Ask a question in plain English"
            role="combobox"
            aria-expanded={showExamples}
            aria-controls={listId}
            aria-activedescendant={showExamples && active >= 0 ? `${listId}-${active}` : undefined}
            onChange={(e) => { setText(e.target.value); setActive(-1); }}
            onFocus={startEditing}
            onBlur={() => { setFocused(false); setOpen(false); }}
            onKeyDown={onKey}
            className={`block resize-none border-0 p-0 shadow-none bg-transparent text-[14px] leading-[22px] text-ink outline-none placeholder:text-muted ${
              expanded ? "min-w-0 flex-1 basis-0 opacity-100" : "w-0 min-w-0 opacity-0 pointer-events-none"
            } ${editing ? "overflow-y-auto" : "overflow-hidden whitespace-nowrap text-ellipsis"}`}
            style={{ outline: "none", height: 22 }}
          />
          {expanded && !editing && (text.trim() ? <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-muted"><CornerDownLeft className="h-3.5 w-3.5" aria-hidden /> to ask</span> : <Kbd>A</Kbd>)}
          {editing && (
            <button
              type="button"
              aria-label="Ask"
              disabled={!canAsk}
              onMouseDown={(e) => { e.preventDefault(); if (canAsk) submit(text); }}
              className="mt-px inline-flex h-[24px] shrink-0 items-center gap-1 rounded-md bg-accent px-2 text-xs font-semibold text-on-accent transition-opacity disabled:cursor-not-allowed disabled:opacity-40"
            >
              Ask <CornerDownLeft className="h-3 w-3" aria-hidden />
            </button>
          )}
          {editing && (
            <p className="basis-full border-t border-line pt-1.5 text-[11px] text-muted">
              <Kbd>Enter</Kbd> to ask · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> new line · <Kbd>Esc</Kbd> close
            </p>
          )}
        </div>
        {showExamples && (
          <div className="ll-panel ll-enter mt-1.5 w-full p-1.5">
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
    </div>
  );
}
