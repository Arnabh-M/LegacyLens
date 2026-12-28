import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { errorText } from "../../api/client";
import { api, qk } from "../../api/endpoints";
import type { GraphEdge, GraphNode } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { LABELS, REL_TEXT, displayName } from "../../theme/labels";
import type { GraphActions } from "../graph/useGraphActions";
import { Skeleton } from "../ui/Toaster";
import { Term } from "../ui/Term";

interface Row { node: GraphNode; edge: GraphEdge; out: boolean }
const DEFAULT_GROUP_LIMIT = 5;

/**
 * Every direct connection as a list: the keyboard (and screen-reader) way through the graph.
 * Caps each relationship group at 5 items with progressive disclosure.
 */
export function Neighbours({ id, actions }: { id: string; actions: GraphActions }) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const onMap = useGraph((s) => s.view.nodes);
  const q = useQuery({ queryKey: qk.neighbors(id), queryFn: () => api.neighbors(id, 60) });
  const list = useRef<HTMLUListElement>(null);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  useEffect(() => setExpanded({}), [id]);

  const groups = useMemo(() => {
    const out = new Map<string, Row[]>();
    for (const edge of q.data?.edges ?? []) {
      const isOut = edge.source === id;
      const other = isOut ? edge.target : edge.source;
      const node = q.data?.nodes.find((n) => n.id === other);
      if (!node) continue;
      const verb = (isOut ? REL_TEXT[edge.type]?.out : REL_TEXT[edge.type]?.in) ?? edge.type;
      out.set(verb, [...(out.get(verb) ?? []), { node, edge, out: isOut }]);
    }
    return [...out.entries()];
  }, [q.data, id]);

  const move = (e: React.KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>("button[data-row]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(i + 1, items.length - 1)]?.focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); items[Math.max(i - 1, 0)]?.focus(); }
  };

  return (
    <section aria-labelledby="nb-title">
      <h3 id="nb-title" className="ll-section">
        Connections {q.data && <span className="normal-case tracking-normal">· {q.data.totalAvailable}</span>}
        <Term k="Confidence" />
      </h3>
      {q.isLoading && <div className="grid gap-2"><Skeleton className="h-7" /><Skeleton className="h-7" /><Skeleton className="h-7" /></div>}
      {q.isError && <p className="text-sm text-danger">{errorText(q.error)}</p>}
      {q.data && groups.length === 0 && <p className="text-sm text-muted">No direct connections. Try opening it instead.</p>}
      <ul ref={list} onKeyDown={move} className="grid gap-3">
        {groups.map(([verb, rows]) => {
          const isAll = Boolean(expanded[verb]);
          const shown = isAll || rows.length <= DEFAULT_GROUP_LIMIT ? rows : rows.slice(0, DEFAULT_GROUP_LIMIT);
          return (
            <li key={verb}>
              <p className="mb-1 text-xs font-medium text-muted">{verb} · {rows.length}</p>
              <ul key={`${verb}-${isAll ? "all" : "cap"}`} className="sx-tab-in grid gap-0.5">
                {shown.map(({ node, edge, out }) => {
                  const m = LABELS[node.label];
                  const Icon = m.icon;
                  return (
                    <li key={edge.id}>
                      <button type="button" data-row onClick={() => void actions.place(node, id)}
                        title={`${edge.confidence}: ${edge.evidence}`}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[13px] hover:bg-raised focus-visible:bg-raised">
                        {out ? <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="outgoing" />
                          : <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-muted" aria-label="incoming" />}
                        <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
                        <span className={`truncate ${m.mono ? "font-mono text-[12.5px]" : ""}`}>{displayName(node.label, node.name, role)}</span>
                        {edge.confidence !== "certain" && (
                          <span className={`ml-auto shrink-0 rounded px-1.5 text-[11px] font-semibold ${edge.confidence === "unresolved" ? "text-danger" : "text-warn"}`}>
                            {edge.confidence}
                          </span>
                        )}
                        {onMap[node.id] && <span className={`${edge.confidence === "certain" ? "ml-auto" : ""} shrink-0 text-[11px] text-muted`}>on map</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {rows.length > DEFAULT_GROUP_LIMIT && (
                <button
                  type="button"
                  onClick={() => setExpanded((e) => ({ ...e, [verb]: !isAll }))}
                  className="mt-1 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-muted hover:bg-raised hover:text-ink"
                >
                  {isAll ? (
                    <>Show less <ChevronUp className="h-3 w-3" aria-hidden /></>
                  ) : (
                    <>Show all {rows.length} <ChevronDown className="h-3 w-3" aria-hidden /></>
                  )}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {q.data?.truncated && (
        <p className="mt-2 text-xs text-muted">Showing {q.data.nodes.length} of {q.data.totalAvailable}. Impact analysis follows them all.</p>
      )}
    </section>
  );
}
