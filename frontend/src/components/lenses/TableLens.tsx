import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Crosshair } from "lucide-react";
import { useMemo, useState } from "react";

import type { NodeLabel } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { namesFor } from "../../theme/labels";
import { ConfidenceChip, NodeName, RiskCell, TagChip, TypeChips, toggled } from "./bits";
import type { LensResult } from "./result";
import { selectEverywhere, showOnMap } from "./select";
import { defaultSort, filterRows, labelCounts, rowsOf, sortRows, type Row, type Sort, type SortKey } from "./table";

const COLUMNS: { key: SortKey; label: string; title: string; numeric?: boolean }[] = [
  { key: "name", label: "Name", title: "Name and type" },
  { key: "label", label: "Type", title: "What kind of thing it is" },
  { key: "where", label: "Where", title: "The module, table, copybook or program it belongs to" },
  { key: "risk", label: "Risk", title: "Change risk, 0 to 100", numeric: true },
  { key: "hop", label: "Hop", title: "Steps away from the start", numeric: true },
  { key: "direction", label: "Direction", title: "Upstream (it depends on) or downstream (it affects)" },
  { key: "confidence", label: "How sure", title: "How sure we are of the link that reached it" },
  { key: "tag", label: "Change", title: "Must change / must test (field impact)" },
];

/** The ranked table: every item of the result, sortable by any column. Click selects it
 * everywhere; double-click (or the target button) shows it on the map. */
export function TableLens({ result }: { result: LensResult }) {
  const role = useSession((s) => s.role) ?? "architect";
  const selected = useGraph((s) => s.selected);
  const rows = useMemo(() => rowsOf(result), [result]);
  const [sort, setSort] = useState<Sort>(() => defaultSort(result));
  const [text, setText] = useState("");
  const [types, setTypes] = useState<ReadonlySet<NodeLabel>>(new Set());
  const shown = useMemo(() => sortRows(filterRows(rows, text, types), sort), [rows, text, types, sort]);
  const hasTags = Object.keys(result.tags).length > 0;
  const cols = COLUMNS.filter((c) => (c.key !== "tag" || hasTags) && (c.key !== "hop" && c.key !== "direction" || result.kind !== "map"));
  const by = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key === "risk" }));

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 border-b border-line px-4 py-2">
        <input className="ll-input !h-8 !w-48 shrink-0 text-[13px]" placeholder="Filter by name or where…" aria-label="Filter rows"
          value={text} onChange={(e) => setText(e.target.value)} />
        <TypeChips counts={labelCounts(rows)} on={types} toggle={(l) => setTypes((s) => toggled(s, l))} />
        <span className="shrink-0 whitespace-nowrap text-xs text-muted" aria-live="polite">{shown.length} of {rows.length} items</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr>
              {cols.map((c) => (
                <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : "none"}
                  className={`sticky top-0 z-10 border-b border-line bg-surface px-3 py-2 font-semibold ${c.numeric ? "text-right" : "text-left"}`}>
                  <button type="button" title={c.title} onClick={() => by(c.key)} className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink">
                    {c.label}
                    {sort.key === c.key && (sort.desc ? <ArrowDown className="h-3 w-3" aria-hidden /> : <ArrowUp className="h-3 w-3" aria-hidden />)}
                  </button>
                </th>
              ))}
              <th scope="col" className="sticky top-0 z-10 border-b border-line bg-surface px-2"><span className="sr-only">Show on map</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <TableRow key={r.id} row={r} cols={cols.map((c) => c.key)} selected={r.id === selected} role={role} />
            ))}
          </tbody>
        </table>
        {shown.length === 0 && (
          <p className="p-6 text-center text-[13px] text-muted">
            {rows.length === 0 ? "Nothing on screen yet. Open a business area on the map, or ask a question." : "Nothing matches the filter."}
          </p>
        )}
      </div>
    </div>
  );
}

function TableRow({ row: r, cols, selected, role }: { row: Row; cols: SortKey[]; selected: boolean; role: "business" | "architect" | "developer" }) {
  const cell: Record<SortKey, React.ReactNode> = {
    name: <NodeName label={r.label} name={r.name} />,
    label: <span className="text-muted">{namesFor(r.label, role).primary}</span>,
    where: <span className="font-mono text-xs text-muted">{r.where ?? "–"}</span>,
    risk: <RiskCell risk={r.risk} band={r.band} />,
    hop: <span className="tabular-nums">{r.hop ?? "–"}</span>,
    direction: <Direction d={r.direction} />,
    confidence: r.confidence ? <ConfidenceChip c={r.confidence} /> : <span className="text-muted">–</span>,
    tag: r.tag ? <TagChip tag={r.tag} /> : <span className="text-muted">–</span>,
  };
  return (
    <tr aria-current={selected ? "true" : undefined} tabIndex={0}
      onClick={() => selectEverywhere(r.id)} onDoubleClick={() => showOnMap(r.id)}
      onKeyDown={(e) => {
        if (e.key === "Enter") selectEverywhere(r.id);
        else if (moveRow(e)) e.preventDefault();
      }}
      className={`cursor-pointer border-b border-line/50 outline-none hover:bg-raised/60 focus-visible:bg-raised ${selected ? "bg-raised shadow-[inset_3px_0_0_var(--ll-accent)]" : ""}`}>
      {cols.map((k) => <td key={k} className={`max-w-[260px] whitespace-nowrap px-3 py-1.5 ${k === "risk" || k === "hop" ? "text-right" : ""}`}>{cell[k]}</td>)}
      <td className="px-2">
        <button type="button" title="Show on the map" aria-label={`Show ${r.name} on the map`}
          onClick={(e) => { e.stopPropagation(); showOnMap(r.id); }} className="rounded p-1 text-muted hover:bg-surface hover:text-ink">
          <Crosshair className="h-3.5 w-3.5" aria-hidden />
        </button>
      </td>
    </tr>
  );
}

/** ↑ ↓ Home End move between rows (BUILD_PLAN §13.4); Enter selects. */
function moveRow(e: React.KeyboardEvent<HTMLTableRowElement>): boolean {
  const rows = Array.from(e.currentTarget.parentElement?.children ?? []) as HTMLElement[];
  const i = rows.indexOf(e.currentTarget);
  const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: rows.length - 1 }[e.key];
  if (to === undefined) return false;
  rows[Math.max(0, Math.min(to, rows.length - 1))]?.focus();
  return true;
}

function Direction({ d }: { d: Row["direction"] }) {
  if (d === "start") return <span className="font-semibold text-accent-text">Start</span>;
  if (d === "upstream") return <span className="inline-flex items-center gap-1 text-info"><ArrowLeft className="h-3 w-3" aria-hidden />Upstream</span>;
  if (d === "downstream") return <span className="inline-flex items-center gap-1 text-accent-text">Downstream<ArrowRight className="h-3 w-3" aria-hidden /></span>;
  return <span className="text-muted">–</span>;
}
