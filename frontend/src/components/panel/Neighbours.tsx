import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronUp, FolderTree, Search } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import { errorText } from "../../api/client";
import { api, qk } from "../../api/endpoints";
import type { GraphEdge, GraphNode, NodeLabel } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { LABELS, REL_TEXT, displayName } from "../../theme/labels";
import type { GraphActions } from "../graph/useGraphActions";
import { Skeleton } from "../ui/Toaster";
import { Term } from "../ui/Term";

export type ConnectionBucket = "all" | "inside" | "upstream" | "downstream";

export interface ConnectionItem {
  node: GraphNode;
  edge: GraphEdge;
  out: boolean;
  verb: string;
  bucket: Exclude<ConnectionBucket, "all">;
}

export interface ConnectionGroups {
  inside: ConnectionItem[];
  upstream: ConnectionItem[];
  downstream: ConnectionItem[];
  total: number;
}

const CONTAINMENT_TYPES = new Set(["CONTAINS", "DEFINES", "HAS_COLUMN", "HAS_MODULE", "HAS_DOMAIN"]);
const DEFAULT_BUCKET_LIMIT = 8;

/** Partition every direct edge into Inside (children owned by this node), Upstream, and Downstream. */
export function classifyConnections(id: string, nodes: GraphNode[], edges: GraphEdge[]): ConnectionGroups {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const inside: ConnectionItem[] = [];
  const upstream: ConnectionItem[] = [];
  const downstream: ConnectionItem[] = [];

  for (const edge of edges) {
    const out = edge.source === id;
    const other = out ? edge.target : edge.source;
    const node = byId.get(other);
    if (!node) continue;
    const verb = (out ? REL_TEXT[edge.type]?.out : REL_TEXT[edge.type]?.in) ?? edge.type.toLowerCase();
    const bucket: Exclude<ConnectionBucket, "all"> = out && CONTAINMENT_TYPES.has(edge.type)
      ? "inside"
      : out
        ? "downstream"
        : "upstream";
    const item: ConnectionItem = { node, edge, out, verb, bucket };
    if (bucket === "inside") inside.push(item);
    else if (bucket === "upstream") upstream.push(item);
    else downstream.push(item);
  }
  return { inside, upstream, downstream, total: inside.length + upstream.length + downstream.length };
}

/**
 * Structured Connections & Inside explorer: groups all connected items into Inside, Upstream,
 * and Downstream buckets with instant text/bucket filtering and progressive disclosure.
 */
export function Neighbours({ id, actions, nodeLabel, initialBucket = "all" }: {
  id: string; actions: GraphActions; nodeLabel?: NodeLabel; initialBucket?: ConnectionBucket;
}) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const onMap = useGraph((s) => s.view.nodes);
  const q = useQuery({ queryKey: qk.neighbors(id), queryFn: () => api.neighbors(id, 60) });
  const list = useRef<HTMLDivElement>(null);
  const [bucket, setBucket] = useState<ConnectionBucket>(initialBucket);
  const [filterText, setFilterText] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setBucket(initialBucket);
  }, [initialBucket, id]);

  useEffect(() => {
    setFilterText("");
    setExpanded({});
  }, [id]);

  const classified = useMemo(
    () => classifyConnections(id, q.data?.nodes ?? [], q.data?.edges ?? []),
    [q.data, id],
  );

  const needle = filterText.trim().toLowerCase();
  const matches = (it: ConnectionItem) => {
    if (!needle) return true;
    const disp = displayName(it.node.label, it.node.name, role).toLowerCase();
    return disp.includes(needle) || it.node.name.toLowerCase().includes(needle) || it.verb.toLowerCase().includes(needle);
  };

  const insideLabel = nodeLabel ? `Inside this ${LABELS[nodeLabel].plain.toLowerCase()}` : "Inside this item";
  const buckets: { id: Exclude<ConnectionBucket, "all">; title: string; badge: "inside" | "up" | "down"; items: ConnectionItem[] }[] = [
    { id: "inside", title: insideLabel, badge: "inside", items: classified.inside.filter(matches) },
    { id: "upstream", title: "Upstream (Feeds in / Called by / Defined in)", badge: "up", items: classified.upstream.filter(matches) },
    { id: "downstream", title: "Downstream (Affects / Calls / Writes / Used by)", badge: "down", items: classified.downstream.filter(matches) },
  ];

  const shownBuckets = buckets.filter((b) => (bucket === "all" ? b.items.length > 0 : b.id === bucket));
  const totalCount = q.data?.totalAvailable ?? classified.total;

  const move = (e: React.KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>("button[data-row]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") { e.preventDefault(); items[Math.min(i + 1, items.length - 1)]?.focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); items[Math.max(i - 1, 0)]?.focus(); }
  };

  return (
    <section aria-labelledby="nb-title" className="grid gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 id="nb-title" className="ll-section !mb-0">
          Connections {q.data && <span className="normal-case tracking-normal">· {totalCount}</span>}
          <Term k="Confidence" />
        </h3>
      </div>

      {classified.total > 6 && (
        <div className="grid gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden />
            <input
              type="search"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder={`Filter ${classified.total} connections…`}
              aria-label={`Filter ${classified.total} connections`}
              className="h-8 w-full rounded-md border border-line bg-raised pl-8 pr-2.5 text-[12px] text-ink outline-none placeholder:text-muted focus:border-accent"
            />
          </div>
          <div role="group" aria-label="Filter by direction" className="flex flex-wrap gap-1">
            {([
              ["all", `All (${classified.total})`],
              ...(classified.inside.length > 0 ? [["inside", `Inside (${classified.inside.length})`] as const] : []),
              ["upstream", `Upstream (${classified.upstream.length})`],
              ["downstream", `Downstream (${classified.downstream.length})`],
            ] as const).map(([bid, label]) => {
              const active = bucket === bid;
              return (
                <button
                  key={bid}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setBucket(bid)}
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                    active ? "border-accent bg-raised font-semibold text-ink" : "border-line bg-surface text-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {q.isLoading && <div className="grid gap-2"><Skeleton className="h-7" /><Skeleton className="h-7" /><Skeleton className="h-7" /></div>}
      {q.isError && <p className="text-sm text-danger">{errorText(q.error)}</p>}
      {q.data && classified.total === 0 && <p className="text-sm text-muted">No direct connections. Try opening it instead.</p>}
      {q.data && classified.total > 0 && shownBuckets.every((b) => b.items.length === 0) && (
        <p className="text-xs text-muted">No connections match “{filterText || bucket}”.</p>
      )}

      <div ref={list} onKeyDown={move} className="grid gap-4">
        {shownBuckets.map((b) => {
          const isAll = Boolean(expanded[b.id]) || Boolean(needle);
          const visible = isAll || b.items.length <= DEFAULT_BUCKET_LIMIT ? b.items : b.items.slice(0, DEFAULT_BUCKET_LIMIT);
          return (
            <div key={b.id}>
              <div className="mb-1.5 flex items-center gap-1.5">
                {b.badge === "inside" ? (
                  <span className="inline-flex items-center gap-1 rounded bg-raised px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-ink">
                    <FolderTree className="h-3 w-3 text-accent-text" aria-hidden /> Inside
                  </span>
                ) : b.badge === "up" ? (
                  <span className="inline-flex items-center gap-1 rounded border border-info/30 bg-info/10 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-info">
                    <ArrowLeft className="h-3 w-3" aria-hidden /> Upstream
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded border border-warn/30 bg-warn/10 px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-warn">
                    Downstream <ArrowRight className="h-3 w-3" aria-hidden />
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-medium text-muted">{b.title}</span>
                <span className="font-mono text-[11px] text-muted">{b.items.length}</span>
              </div>

              <ul key={`${b.id}-${isAll ? "all" : "cap"}`} className="sx-tab-in grid gap-1">
                {visible.map(({ node, edge, verb }) => {
                  const m = LABELS[node.label];
                  const Icon = m.icon;
                  return (
                    <li key={edge.id}>
                      <button
                        type="button"
                        data-row
                        onClick={() => void actions.place(node, id)}
                        title={`${edge.confidence}: ${edge.evidence || verb}`}
                        className="group flex w-full items-center gap-2 rounded-lg border border-line/70 bg-raised/45 px-2.5 py-1.5 text-left text-[12.5px] transition-colors hover:border-line-strong hover:bg-raised focus-visible:bg-raised"
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
                        <span className={`min-w-0 truncate font-semibold text-ink ${m.mono ? "font-mono text-[12px]" : ""}`}>
                          {displayName(node.label, node.name, role)}
                        </span>
                        <span className="shrink-0 rounded bg-surface px-1.5 py-0.5 text-[10.5px] text-muted">{verb}</span>
                        {edge.confidence !== "certain" && (
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-semibold capitalize ${
                            edge.confidence === "unresolved" ? "bg-danger/15 text-danger" : "bg-warn/15 text-warn"
                          }`}>
                            {edge.confidence}
                          </span>
                        )}
                        {onMap[node.id] && <span className="ml-auto shrink-0 text-[10.5px] text-muted">on map</span>}
                        <ArrowRight className={`${onMap[node.id] ? "" : "ml-auto "}h-3.5 w-3.5 shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100`} aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ul>

              {!needle && b.items.length > DEFAULT_BUCKET_LIMIT && (
                <button
                  type="button"
                  onClick={() => setExpanded((e) => ({ ...e, [b.id]: !isAll }))}
                  className="mt-1.5 inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11.5px] font-medium text-muted hover:bg-raised hover:text-ink"
                >
                  {isAll ? (
                    <>Show less <ChevronUp className="h-3 w-3" aria-hidden /></>
                  ) : (
                    <>Show all {b.items.length} <ChevronDown className="h-3 w-3" aria-hidden /></>
                  )}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {q.data?.truncated && (
        <p className="mt-2 text-xs text-muted">Showing {q.data.nodes.length} of {totalCount}. Impact analysis follows them all.</p>
      )}
    </section>
  );
}
