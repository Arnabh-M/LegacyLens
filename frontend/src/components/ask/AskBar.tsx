import { CornerDownLeft, Loader2, Sparkles } from "lucide-react";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useAsk } from "../../store/ask";
import { useGraph } from "../../store/graph";
import { useUiLayout } from "../../store/uiLayout";
import { Kbd } from "../ui/TypeBadge";
import { SYNTHETIC_EXAMPLES, examplesForNodes } from "./askExamples";

export const ASK_ID = "ll-ask";

/** The six demo questions (BUILD_PLAN §15): each routes to a vetted template. */
export const EXAMPLES = SYNTHETIC_EXAMPLES;

/** Ask in plain English (top bar). Focus/click opens a layered Spotlight popover with auto-grow textarea. */
export function AskBar({ variant = "default" }: { variant?: "default" | "unified" }) {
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
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const leaveTimer = useRef<number | null>(null);
  const listId = useId();
  const busy = status === "asking" || status === "running";

  useEffect(() => setText(question), [question]); // a suggestion or a pick asked something new
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", close);
    window.addEventListener("keydown", onShortcut);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onShortcut);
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

  const closeEditor = () => {
    setOpen(false);
    setHovered(false);
    setFocused(false);
    inputRef.current?.blur();
  };

  const submit = (q: string) => {
    setOpen(false);
    setText(q);
    inputRef.current?.blur();
    void ask(q);
  };
  const showHints = useUiLayout((s) => s.showShortcutHints);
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

  const startEditing = () => {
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
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      closeEditor();
    }
  };

  const canAsk = text.trim().length >= 2 && !busy;
  const unified = variant === "unified";

  return (
    <>
      {editing && (
        <div
          data-ask-backdrop
          aria-hidden
          className="sx-fade-in fixed inset-0 z-40 bg-black/35 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            e.preventDefault();
            closeEditor();
          }}
        />
      )}
      <div
        ref={wrap}
        data-tour="ask"
        onMouseEnter={enter}
        onMouseLeave={leave}
        title={unified ? "Ask LegacyLens (A or ⌘K)" : expanded ? undefined : "Ask a question (A or ⌘K)"}
        className={unified
          ? "relative h-8 min-w-0 flex-1"
          : `relative h-[36px] min-w-0 shrink transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
              expanded && !editing ? "w-[360px] max-w-full" : "w-[110px]"
            }`}
      >
        {/* Keep a quiet slot in the top bar while the Spotlight popover floats centered */}
        {editing && (
          <div
            aria-hidden
            className={unified
              ? "flex h-8 w-full items-center gap-2 rounded-md px-2.5 text-xs text-muted opacity-60"
              : "flex h-[36px] w-full items-center justify-center gap-1.5 rounded-[10px] border border-line bg-raised px-2.5 opacity-60"}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent-text" />
            <span className="truncate font-medium text-ink">{unified ? "Ask or search LegacyLens…" : "Ask"}</span>
          </div>
        )}
        <div
          key="ask-card"
          data-ask-popover={editing ? "true" : undefined}
          onMouseDown={(e) => {
            if (editing && e.target !== inputRef.current && !(e.target as HTMLElement).closest("button, [role=option]")) {
              e.preventDefault();
              inputRef.current?.focus();
            }
          }}
          className={
            editing
              ? "ll-panel sx-pop-in fixed left-1/2 top-16 z-50 w-[min(640px,90vw)] -translate-x-1/2 overflow-hidden rounded-lg border border-accent bg-surface p-0 shadow-2xl"
              : "relative z-10 w-full"
          }
        >
          <div
            data-ask-trigger={editing || unified ? undefined : "true"}
            onClick={() => inputRef.current?.focus()}
            className={`flex rounded-md ${
              editing
                ? "min-h-[48px] flex-wrap items-start gap-x-2.5 gap-y-2 border-0 bg-surface px-3.5 pb-2.5 pt-3"
                : unified
                  ? "h-8 cursor-pointer items-center gap-2 bg-transparent px-2"
                  : expanded
                    ? "h-[36px] items-center gap-2.5 border border-line bg-raised px-3"
                    : "h-[36px] cursor-pointer items-center justify-center gap-1.5 border border-line bg-raised px-2.5"
            }`}
          >
            <span className={`flex h-[22px] shrink-0 items-center ${editing ? "" : unified ? "h-8" : "h-[34px]"}`}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin text-accent-text" aria-hidden /> : <Sparkles className="h-3.5 w-3.5 text-accent-text" aria-hidden />}
            </span>
            {!editing && unified && (
              <span className="min-w-0 flex-1 truncate text-[12.5px] text-muted">
                {text.trim() ? <span className="text-ink">{text}</span> : "Ask or search LegacyLens…"}
              </span>
            )}
            {!expanded && !editing && !unified && <span className="text-xs font-semibold text-ink">Ask</span>}
            {showHints && !expanded && !editing && !unified && <Kbd>⌘K</Kbd>}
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
              className={`block resize-none border-0 bg-transparent p-0 text-[14px] leading-[22px] text-ink shadow-none outline-none placeholder:text-muted ${
                editing || (!unified && expanded)
                  ? "min-w-0 flex-1 basis-0 opacity-100"
                  : "pointer-events-none w-0 min-w-0 opacity-0"
              } ${editing ? "overflow-y-auto" : "overflow-hidden whitespace-nowrap text-ellipsis"}`}
              style={{ outline: "none", height: 22 }}
            />
            {showHints && !editing && unified && <Kbd>⌘K</Kbd>}
            {!unified && expanded && !editing && (text.trim() ? <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-muted"><CornerDownLeft className="h-3.5 w-3.5" aria-hidden /> to ask</span> : showHints ? <Kbd>A</Kbd> : null)}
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
            {showHints && editing && (
              <p className="basis-full border-t border-line pt-1.5 text-[11px] text-muted">
                <Kbd>Enter</Kbd> to ask · <Kbd>Shift</Kbd>+<Kbd>Enter</Kbd> new line · <Kbd>Esc</Kbd> close
              </p>
            )}
          </div>
          {editing && showExamples && (
            <div className="border-t border-line bg-surface p-1.5">
              <p className="px-3 pb-1 pt-1.5 text-xs font-semibold text-muted">Try asking (each one uses a vetted query you can inspect)</p>
              <ul id={listId} role="listbox" aria-label="Example questions">
                {examples.map((q, i) => (
                  <li key={q} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                    onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); submit(q); }}
                    className={`cursor-pointer rounded-md px-3 py-2 text-[13px] ${i === active ? "bg-raised" : ""}`}>{q}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
