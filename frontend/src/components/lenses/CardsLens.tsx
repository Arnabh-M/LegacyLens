import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { api, qk } from "../../api/endpoints";
import type { ChangeTag, NodeLabel, RiskBand } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useLens } from "../../store/lens";
import { TAG_TEXT } from "../impact/summary";
import { LoadFailed, SkeletonLines, TypeChips, toggled } from "./bits";
import { cardIds, filterCards, groupCards } from "./cards";
import { GroupByToggle } from "./GroupByToggle";
import { KnowledgeCard } from "./KnowledgeCard";
import type { LensResult } from "./result";
import { labelCounts } from "./table";

/** One knowledge card per item of the result, in a filterable grid, grouped by business area
 * or cluster. The cards come from POST /api/cards (one request, cached). */
export function CardsLens({ result }: { result: LensResult }) {
  const ids = useMemo(() => cardIds(result), [result]);
  const q = useQuery({ queryKey: qk.cards(ids), queryFn: ({ signal }) => api.cards(ids, signal), enabled: ids.length > 0, placeholderData: keepPreviousData });
  const selected = useGraph((s) => s.selected);
  const groupBy = useLens((s) => s.groupBy);
  const [text, setText] = useState("");
  const [types, setTypes] = useState<ReadonlySet<NodeLabel>>(new Set());
  const [band, setBand] = useState<RiskBand | "">("");
  const [tag, setTag] = useState<ChangeTag | "">("");
  const tags = result.tags;
  const hasTags = Object.keys(tags).length > 0;
  const cards = q.data ?? [];
  const shown = filterCards(cards, { text, types, band, tag, tags });
  const groups = groupCards(shown, groupBy, result.startId);

  if (ids.length === 0) return <p className="p-6 text-[13px] text-muted">Nothing on screen yet.</p>;
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-4 pt-2 text-xs">
        <input className="ll-input !h-8 !w-44 shrink-0 text-[13px]" placeholder="Filter cards…" aria-label="Filter cards" value={text} onChange={(e) => setText(e.target.value)} />
        <TypeChips counts={labelCounts(cards)} on={types} toggle={(l) => setTypes((s) => toggled(s, l))} />
      </div>
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2 text-xs">
        <select className="ll-input !h-8 !w-auto text-xs" aria-label="Risk" value={band} onChange={(e) => setBand(e.target.value as RiskBand | "")}>
          <option value="">Any risk</option><option value="high">High risk</option><option value="medium">Medium risk</option><option value="low">Low risk</option>
        </select>
        {hasTags && (
          <select className="ll-input !h-8 !w-auto text-xs" aria-label="Change tag" value={tag} onChange={(e) => setTag(e.target.value as ChangeTag | "")}>
            <option value="">Any change tag</option>
            {(Object.keys(TAG_TEXT) as ChangeTag[]).map((t) => <option key={t} value={t}>{TAG_TEXT[t].label}</option>)}
          </select>
        )}
        <GroupByToggle />
        <span className="ml-auto shrink-0 whitespace-nowrap text-muted" aria-live="polite">{shown.length} of {cards.length} cards</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
        {q.isPending && <SkeletonLines n={6} />}
        {q.isError && <LoadFailed what="the cards" error={q.error} retry={() => void q.refetch()} />}
        {groups.map((g) => (
          <section key={g.name} aria-label={g.name} className="mb-4">
            <h3 className="ll-section">{g.name} · {g.cards.length}</h3>
            <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(270px, 1fr))" }}>
              {g.cards.map((c) => (
                <KnowledgeCard key={c.id} card={c} tag={tags[c.id]?.tag ?? null} selected={c.id === selected} isStart={c.id === result.startId} />
              ))}
            </div>
          </section>
        ))}
        {q.isSuccess && shown.length === 0 && <p className="p-6 text-center text-[13px] text-muted">No card matches the filter.</p>}
      </div>
    </div>
  );
}
