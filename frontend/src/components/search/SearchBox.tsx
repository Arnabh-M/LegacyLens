import { useQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import type { SearchHit } from "../../api/types";
import { useSession } from "../../store/session";
import { LABELS, displayName, namesFor } from "../../theme/labels";
import type { GraphActions } from "../graph/useGraphActions";
import { Kbd, Tech } from "../ui/TypeBadge";

export const SEARCH_ID = "ll-search";

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** Type-ahead over every name in the graph (debounced 150 ms, arrow keys + Enter, Esc to close). */
export function SearchBox({ actions }: { actions: GraphActions }) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDebounced(text.trim(), 150);
  const listId = useId();
  const wrap = useRef<HTMLDivElement>(null);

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
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const choose = (h: SearchHit) => {
    setOpen(false);
    (document.getElementById(SEARCH_ID) as HTMLInputElement | null)?.blur();
    void actions.reveal(h.id);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(a + 1, hits.length - 1)); }
    if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    if (e.key === "Enter" && hits[active]) { e.preventDefault(); choose(hits[active]); }
    if (e.key === "Escape") { setOpen(false); (e.target as HTMLInputElement).blur(); }
  };

  const show = open && q.length >= 2;
  return (
    <div ref={wrap} className="relative w-full min-w-[180px] max-w-[280px]">
      <div
        className="flex h-[38px] items-center gap-2 rounded-[12px]! border border-transparent! px-3
          transition-[border-color,box-shadow] duration-[180ms] hover:border-orange-400! focus-within:border-amber-400!
          focus-within:shadow-[0_0_0_3px_color-mix(in_srgb,var(--ll-accent)_26%,transparent)]! motion-reduce:transition-none
          [&>kbd]:rounded-[5px]! [&>kbd]:border-orange-400/40 [&>kbd]:bg-orange-400/10 [&>kbd]:text-orange-200"
        style={{ background: "linear-gradient(var(--color-black), var(--color-black)) padding-box, linear-gradient(110deg, var(--ll-accent), var(--color-orange-800)) border-box" }}
      >
        {res.isFetching ? <Loader2 className="h-4 w-4 animate-spin shrink-0 text-orange-400" aria-hidden /> : <Search className="h-4 w-4 shrink-0 text-orange-400" aria-hidden />}
        <input id={SEARCH_ID} value={text} placeholder="Search programs, data items, tables, jobs…"
          role="combobox" aria-expanded={show} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={show && hits[active] ? `${listId}-${active}` : undefined}
          onChange={(e) => { setText(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          className="h-full flex-1 bg-transparent text-ink outline-none placeholder:text-muted" style={{ outline: "none" }} />
        <Kbd>/</Kbd>
      </div>
      {show && (
        <div className="ll-panel ll-enter absolute left-0 right-0 top-11 z-40 p-1.5">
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
          {hits.length > 0 && (
            <p className="mt-1 border-t border-line px-3 pb-1 pt-2 text-xs text-muted">
              <Kbd>↑</Kbd> <Kbd>↓</Kbd> to move · <Kbd>Enter</Kbd> to show it on the map · tolerates one typo
            </p>
          )}
        </div>
      )}
    </div>
  );
}
