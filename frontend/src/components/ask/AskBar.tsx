import { CornerDownLeft, Loader2, Sparkles } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { useAsk } from "../../store/ask";
import { Kbd } from "../ui/TypeBadge";

export const ASK_ID = "ll-ask";

/** The six demo questions (BUILD_PLAN §15): each routes to a vetted template. */
export const EXAMPLES = [
  "What is affected if CUST-ACCT-NO changes length?",
  "Which programs depend on ACCTUPD?",
  "Which business rules relate to CUST_MASTER?",
  "How does LNCALC01 reach CUST_MASTER?",
  "Which programs nobody calls?",
  "Show the riskiest programs in Loans.",
];

/** Ask in plain English (top bar). Enter asks; on focus it offers example questions. */
export function AskBar() {
  const question = useAsk((s) => s.question);
  const status = useAsk((s) => s.status);
  const ask = useAsk((s) => s.ask);
  const [text, setText] = useState(question);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const wrap = useRef<HTMLDivElement>(null);
  const listId = useId();
  const busy = status === "asking" || status === "running";

  useEffect(() => setText(question), [question]); // a suggestion or a pick asked something new
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const submit = (q: string) => {
    setOpen(false);
    setText(q);
    (document.getElementById(ASK_ID) as HTMLInputElement | null)?.blur();
    void ask(q);
  };
  const showExamples = open && !text.trim();

  const onKey = (e: React.KeyboardEvent) => {
    if (showExamples && e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, EXAMPLES.length - 1)); }
    else if (showExamples && e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const example = showExamples ? EXAMPLES[active] : undefined;
      if (example) submit(example);
      else if (text.trim().length >= 2) submit(text);
    } else if (e.key === "Escape") { setOpen(false); (e.target as HTMLInputElement).blur(); }
  };

  return (
    <div ref={wrap} data-tour="ask" className="relative hidden min-w-[200px] flex-1 xl:block">
      <div
        className="flex h-[38px] items-center gap-2 rounded-[12px]! border border-transparent! px-3
          transition-[border-color,box-shadow] duration-[180ms] hover:border-orange-400! focus-within:border-amber-400!
          focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--ll-accent)_26%,transparent)]! motion-reduce:transition-none
          [&>kbd]:rounded-[5px]! [&>kbd]:border-orange-400/40 [&>kbd]:bg-orange-400/10 [&>kbd]:text-orange-200"
        style={{ background: "linear-gradient(var(--color-black), var(--color-black)) padding-box, linear-gradient(110deg, var(--ll-accent), var(--color-amber-500) 32%, var(--color-orange-700)) border-box" }}
      >
        {busy ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" aria-hidden /> : <Sparkles className="drop-shadow-sm drop-shadow-orange-400/50 h-4 w-4 shrink-0 text-amber-400" aria-hidden />}
        <input id={ASK_ID} value={text} placeholder="Ask: “What is affected if CUST-ACCT-NO changes length?”"
          aria-label="Ask a question in plain English" role="combobox" aria-expanded={showExamples} aria-controls={listId}
          aria-activedescendant={showExamples && active >= 0 ? `${listId}-${active}` : undefined}
          onChange={(e) => { setText(e.target.value); setActive(-1); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          className="h-full min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-slate-400" style={{ outline: "none" }} />
        {text.trim() ? <span className="flex shrink-0 items-center gap-1 whitespace-nowrap text-xs text-muted"><CornerDownLeft className="h-3.5 w-3.5" aria-hidden /> to ask</span> : <Kbd>A</Kbd>}
      </div>
      {showExamples && (
        <div className="ll-panel ll-enter absolute left-0 right-0 top-11 z-40 p-1.5">
          <p className="px-3 pb-1 pt-2 text-xs font-semibold text-muted">Try asking (each one uses a vetted query you can inspect)</p>
          <ul id={listId} role="listbox" aria-label="Example questions">
            {EXAMPLES.map((q, i) => (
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
