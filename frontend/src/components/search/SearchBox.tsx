import { useQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import type { SearchHit } from "../../api/types";
import { useSession } from "../../store/session";
import { LABELS, displayName, namesFor } from "../../theme/labels";
import type { GraphActions } from "../graph/useGraphActions";
import { useUiLayout } from "../../store/uiLayout";
import { Kbd, Tech } from "../ui/TypeBadge";

export const SEARCH_ID = "ll-search";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** Type-ahead over every name in the graph (debounced 150 ms, arrow keys + Enter, Esc to close). */
export function SearchBox({ actions, variant = "default" }: { actions: GraphActions; variant?: "default" | "unified" }) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDebounced(text.trim(), 150);
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const leaveTimer = useRef<number | null>(null);

  const res = useQuery({
    queryKey: ["search", q],
    queryFn: ({ signal }) => api.search(q, 8, signal),
    enabled: q.length >= 2,
    staleTime: 60_000,
  });
  const hits = res.data ?? [];

  useEffect(() => setActive(0), [q]);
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

  const choose = (h: SearchHit) => {
    setOpen(false);
    inputRef.current?.blur();
    void actions.reveal(h.id);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, hits.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    if (e.key === "Enter" && hits[active]) { e.preventDefault(); choose(hits[active]); }
    if (e.key === "Escape") { setOpen(false); setHovered(false); inputRef.current?.blur(); }
  };

  const show = open && q.length >= 2;
  const showHints = useUiLayout((s) => s.showShortcutHints);
  const unified = variant === "unified";
  const expanded = unified ? focused : hovered || focused || text.trim().length > 0;

  if (unified) {
    return (
      <div ref={wrap} className="relative shrink-0">
        <button
          type="button"
          onClick={() => inputRef.current?.focus()}
          title="Quick find node (/)"
          aria-label="Quick find node (/)"
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted hover:bg-surface hover:text-ink"
        >
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {showHints && <Kbd>/</Kbd>}
        </button>
        <div
          className={
            expanded
              ? "ll-panel ll-enter absolute right-0 top-10 z-[60] w-[min(460px,90vw)] rounded-lg border border-accent bg-surface p-2 shadow-2xl"
              : "pointer-events-none absolute right-0 top-0 h-0 w-0 overflow-hidden opacity-0"
          }
        >
          <div className="flex h-9 items-center gap-2 rounded-md border border-line bg-raised px-2.5 focus-within:border-accent">
            {res.isFetching ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted" aria-hidden /> : <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />}
            <input
              ref={inputRef}
              id={SEARCH_ID}
              value={text}
              placeholder="Jump to program, field, table, or job…"
              aria-label="Search programs, data items, tables, jobs"
              role="combobox"
              aria-expanded={show}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={show && hits[active] ? `${listId}-${active}` : undefined}
              onChange={(e) => { setText(e.target.value); setOpen(true); }}
              onFocus={() => { setFocused(true); setOpen(true); }}
              onBlur={() => { setFocused(false); setOpen(false); }}
              onKeyDown={(e) => {
                if (e.key === "Escape") { e.stopPropagation(); setOpen(false); setFocused(false); inputRef.current?.blur(); return; }
                onKey(e);
              }}
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-ink outline-none placeholder:text-muted"
              style={{ outline: "none" }}
            />
            {showHints && <Kbd>Esc</Kbd>}
          </div>
          {show && (
            <div className="mt-1.5 max-h-[60vh] overflow-y-auto pt-1">
              {res.isError && <p className="p-2.5 text-sm text-danger">{errorText(res.error)}</p>}
              {res.isSuccess && hits.length === 0 && (
                <p className="p-2.5 text-sm text-muted">Nothing matches “{q}”. Try <span className="font-mono">ACCT</span> or <span className="font-mono">CUST</span>.</p>
              )}
              <ul id={listId} role="listbox" aria-label="Search results">
                {hits.map((h, i) => {
                  const m = LABELS[h.label];
                  const Icon = m.icon;
                  const names = namesFor(h.label, role);
                  return (
                    <li key={h.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                      onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(h); }}
                      className={`cursor-pointer rounded-md px-2.5 py-2 ${i === active ? "bg-raised" : ""}`}>
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
                        <span className={`font-semibold ${m.mono ? "font-mono text-[13px]" : ""}`}>{displayName(h.label, h.name, role)}</span>
                        <Tech>{names.primary}{names.secondary ? ` · ${names.secondary}` : ""}</Tech>
                      </div>
                      <p className="ml-6 mt-0.5 text-[12.5px] text-muted">{h.context}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={wrap}
      onMouseEnter={enter}
      onMouseLeave={leave}
      title={expanded ? undefined : "Search nodes (/)"}
      className={`relative shrink-0 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
        expanded ? "w-[300px] max-w-full" : "w-[38px]"
      }`}
    >
      <div
        onClick={() => inputRef.current?.focus()}
        className={`flex h-[38px] items-center rounded-[10px] border border-line bg-raised focus-within:border-accent focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--ll-accent)_25%,transparent)] ${
          expanded ? "gap-2 px-3" : "cursor-pointer justify-center px-0"
        }`}
      >
        {res.isFetching ? <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted" aria-hidden /> : <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden />}
        <input
          ref={inputRef}
          id={SEARCH_ID}
          value={text}
          placeholder="Search nodes…"
          aria-label="Search programs, data items, tables, jobs"
          role="combobox"
          aria-expanded={show}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={show && hits[active] ? `${listId}-${active}` : undefined}
          onChange={(e) => { setText(e.target.value); setOpen(true); }}
          onFocus={() => { setFocused(true); setOpen(true); }}
          onBlur={() => { setFocused(false); setOpen(false); }}
          onKeyDown={onKey}
          className={`h-full bg-transparent text-ink outline-none placeholder:text-muted ${
            expanded ? "min-w-0 flex-1 opacity-100" : "w-0 min-w-0 opacity-0 pointer-events-none"
          }`}
          style={{ outline: "none" }}
        />
        {showHints && expanded && <Kbd>/</Kbd>}
      </div>
      {show && (
        <div className="ll-panel ll-enter absolute left-0 top-11 z-[60] w-[440px] max-w-[calc(100vw-2rem)] p-1.5">
          {res.isError && <p className="p-3 text-sm text-danger">{errorText(res.error)}</p>}
          {res.isSuccess && hits.length === 0 && (
            <p className="p-3 text-sm text-muted">Nothing matches “{q}”. Try part of a name, e.g. <span className="font-mono">ACCT</span> or <span className="font-mono">CUST</span>.</p>
          )}
          <ul id={listId} role="listbox" aria-label="Search results">
            {hits.map((h, i) => {
              const m = LABELS[h.label];
              const Icon = m.icon;
              const names = namesFor(h.label, role);
              return (
                <li key={h.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}
                  onMouseEnter={() => setActive(i)} onMouseDown={(e) => { e.preventDefault(); choose(h); }}
                  className={`cursor-pointer rounded-lg px-3 py-2 ${i === active ? "bg-raised" : ""}`}>
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
                    <span className={`font-semibold ${m.mono ? "font-mono text-[13px]" : ""}`}>{displayName(h.label, h.name, role)}</span>
                    <Tech>{names.primary}{names.secondary ? ` · ${names.secondary}` : ""}</Tech>
                  </div>
                  <p className="ml-6 mt-0.5 text-[13px] text-muted">{h.context}</p>
                </li>
              );
            })}
          </ul>
          {showHints && hits.length > 0 && (
            <p className="mt-1 border-t border-line px-3 pb-1 pt-2 text-xs text-muted">
              <Kbd>↑</Kbd> <Kbd>↓</Kbd> to move · <Kbd>Enter</Kbd> to show it on the map · tolerates one typo
            </p>
          )}
        </div>
      )}
    </div>
  );
}
