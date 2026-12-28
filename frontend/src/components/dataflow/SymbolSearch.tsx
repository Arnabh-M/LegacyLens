import { Loader2, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { errorText } from "../../api/client";
import { useDfSymbols } from "./api";
import { clashKeys, lineLabel } from "./model";
import type { DfVariable } from "./types";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/**
 * Find a variable by name (and optionally program). Every result is one scoped declaration: the same
 * name in several programs is listed once per program and the user picks; nothing is auto-picked.
 */
export function SymbolSearch({ onPick, onCancel, autoFocus = false, wide = false }: {
  onPick: (v: DfVariable) => void;
  onCancel?: () => void;
  autoFocus?: boolean;
  wide?: boolean;
}) {
  const [text, setText] = useState("");
  const [program, setProgram] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDebounced(text.trim().toUpperCase(), 250);
  const pgm = useDebounced(program.trim().toUpperCase(), 250);
  const res = useDfSymbols(q, pgm, true);
  const items = res.data?.items ?? [];
  const clashes = clashKeys(items);
  const wrap = useRef<HTMLDivElement>(null);
  const listId = useId();
  const show = open && (q.length >= 2 || pgm.length >= 2);

  useEffect(() => setActive(0), [q, pgm]);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const choose = (v: DfVariable) => { setOpen(false); onPick(v); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && show && items[active]) { e.preventDefault(); choose(items[active]); }
    else if (e.key === "Escape") { e.preventDefault(); if (show) setOpen(false); else onCancel?.(); }
  };

  return (
    <div ref={wrap} className={`relative ${wide ? "w-full" : "w-[420px] max-w-full"}`}>
      <div className="flex h-9 items-stretch border-[1.5px] border-[var(--sx-ink)] bg-[var(--sx-surface)] focus-within:border-[var(--sx-brand)]">
        <span className="flex items-center pl-2.5 text-[var(--sx-ink-muted)]">
          {res.isFetching ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
        </span>
        <input value={text} autoFocus={autoFocus} spellCheck={false} placeholder="Variable name, e.g. part of a COBOL data name"
          aria-label="Variable name" role="combobox" aria-expanded={show} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={show && items[active] ? `${listId}-${active}` : undefined}
          onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          className="df-input sx-mono min-w-0 flex-1 bg-transparent px-2 text-[13px] uppercase outline-none placeholder:normal-case placeholder:text-[var(--sx-ink-muted)]"
          style={{ outline: "none" }} />
        <input value={program} spellCheck={false} placeholder="Program (optional)" aria-label="Program filter (optional)"
          onChange={(e) => { setProgram(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          className="df-input sx-mono w-[150px] shrink-0 border-l border-[var(--sx-hairline)] bg-transparent px-2 text-[12px] uppercase outline-none placeholder:normal-case placeholder:text-[var(--sx-ink-muted)]"
          style={{ outline: "none" }} />
      </div>
      {show && (
        <div className="sx-in-fade absolute left-0 right-0 top-10 z-[60] max-h-[340px] overflow-y-auto border-[1.5px] border-[var(--sx-ink)] bg-[var(--sx-surface)] p-1">
          {res.isError && (
            <p className="p-2.5 text-[12px]">{errorText(res.error)} <button type="button" className="sx-link" onClick={() => void res.refetch()}>Retry</button></p>
          )}
          {res.isLoading && <p className="p-2.5 text-[12px] text-[var(--sx-ink-muted)]" role="status">Searching…</p>}
          {res.isSuccess && items.length === 0 && (
            <p className="p-2.5 text-[12px] text-[var(--sx-ink-muted)]">No variable matches{q ? ` “${q}”` : ""}{pgm ? ` in ${pgm}` : ""}.</p>
          )}
          <ul id={listId} role="listbox" aria-label="Matching variables">
            {items.map((v, i) => {
              const clash = clashes.has(`${v.program}/${v.name}`);
              return (
                <li key={v.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                  onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(v); }}
                  className={`flex cursor-pointer items-baseline gap-2 px-2.5 py-1.5 ${i === active ? "bg-[var(--sx-surface-alt)]" : ""}`}>
                  <span className="sx-mono truncate text-[12.5px] font-semibold">{v.name}</span>
                  <span className="sx-mono shrink-0 text-[11px] text-[var(--sx-ink-muted)]">{v.program}</span>
                  {clash && <span className="sx-mono shrink-0 text-[10.5px] text-[var(--sx-ink-muted)]">{v.storage} · {lineLabel(v.declaration)}</span>}
                  {!v.traceable && <span className="ml-auto shrink-0 text-[10.5px] text-[var(--sx-ink-muted)]">no flows found</span>}
                </li>
              );
            })}
          </ul>
          {res.data && res.data.total > items.length && (
            <p className="border-t border-[var(--sx-hairline)] px-2.5 pb-1 pt-1.5 text-[11px] text-[var(--sx-ink-muted)]">
              Showing {items.length} of {res.data.total.toLocaleString("en-US")}. Type more of the name, or add a program.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
