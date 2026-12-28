import { useQuery } from "@tanstack/react-query";
import { ChevronRight, X } from "lucide-react";
import { Fragment, useMemo, useState } from "react";

import { api, qk } from "../../api/endpoints";
import type { MatrixCell, MatrixRow } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useLens } from "../../store/lens";
import { ConfidenceChip, LoadFailed, SkeletonLines } from "./bits";
import { GroupByToggle } from "./GroupByToggle";
import { cellKey, cellMap, cellText, modulesOf, orderRows, programsOf, shade } from "./matrix";
import type { LensResult } from "./result";
import { selectEverywhere } from "./select";

const CELL = 22;

/** Modules × modules (or the programs inside one module). Row = depends on column. Shade =
 * how many links; red corner = some are unresolved dynamic calls. Click a cell for its links. */
export function MatrixLens({ result }: { result: LensResult }) {
  const module = useLens((s) => s.matrixModule);
  const setModule = useLens((s) => s.setMatrixModule);
  const groupBy = useLens((s) => s.groupBy);
  const selected = useGraph((s) => s.selected);
  const q = useQuery({ queryKey: qk.matrix(module), queryFn: () => api.matrix(module) });
  const inResult = useMemo(() => (module ? programsOf(result) : modulesOf(result)), [result, module]);
  const [onlyResult, setOnlyResult] = useState(result.kind !== "map" && inResult.size >= 2);
  const [cell, setCell] = useState<MatrixCell | null>(null);

  const selectedRow = useMemo(() => {
    if (!selected) return null;
    if (module) return selected;
    const n = result.nodes.find((x) => x.id === selected);
    const m = n?.props.module;
    return selected.startsWith("Module:") ? selected : typeof m === "string" ? `Module:${m}` : null;
  }, [selected, module, result]);

  if (q.isPending) return <div className="p-6"><SkeletonLines n={8} /></div>;
  if (q.isError) return <LoadFailed className="p-6" what="the matrix" error={q.error} retry={() => void q.refetch()} />;

  const data = q.data;
  const all = data.rows;
  const markedCount = all.filter((r) => inResult.has(r.id)).length;
  const filtered = onlyResult && markedCount ? all.filter((r) => inResult.has(r.id)) : all;
  const { rows, groups } = orderRows(filtered, groupBy);
  const cells = cellMap(data.cells);
  const ids = new Set(rows.map((r) => r.id));
  const max = Math.max(1, ...data.cells.filter((c) => ids.has(c.source) && ids.has(c.target)).map((c) => c.weight));
  const name = (id: string) => all.find((r) => r.id === id)?.name ?? id;
  const groupStart = new Set(groups.map((g) => g.start));

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-2.5 text-[13px]">
        <nav aria-label="Matrix level" className="flex items-center gap-1">
          <button type="button" onClick={() => { setModule(null); setCell(null); }}
            className={module ? "text-accent-text hover:underline" : "font-semibold"}>All modules</button>
          {module && <><ChevronRight className="h-3.5 w-3.5 text-muted" aria-hidden /><span className="font-semibold">Programs in <span className="font-mono">{data.scope?.replace(/^Module:/, "")}</span></span></>}
        </nav>
        <label className={`flex items-center gap-1.5 ${markedCount ? "" : "opacity-50"}`}>
          <input type="checkbox" checked={onlyResult && markedCount > 0} disabled={!markedCount} onChange={(e) => setOnlyResult(e.target.checked)} />
          Only {module ? "programs" : "modules"} in this result ({markedCount} of {all.length})
        </label>
        <GroupByToggle />
        <span className="ml-auto text-xs text-muted">Row depends on column · darker = more links</span>
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-auto p-4">
          {rows.length === 0 ? <p className="text-[13px] text-muted">Nothing to show.</p> : (
            <table className="border-collapse text-xs" aria-label={`Dependency matrix, ${rows.length} ${module ? "programs" : "modules"}`}>
              <thead>
                <tr>
                  <th scope="col" className="sticky left-0 top-0 z-20 bg-surface"><span className="sr-only">Row depends on column</span></th>
                  {rows.map((c, j) => (
                    <th key={c.id} scope="col" className={`sticky top-0 z-10 bg-surface align-bottom ${groupStart.has(j) && j > 0 ? "border-l-2 border-line-strong" : ""}`} style={{ width: CELL, minWidth: CELL }}>
                      <span className={`mx-auto block h-28 font-mono font-normal [writing-mode:vertical-rl] rotate-180 truncate ${c.id === selectedRow ? "font-semibold text-accent-text" : inResult.has(c.id) ? "text-ink" : "text-muted"}`}
                        title={c.name}>{c.name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <Fragment key={r.id}>
                    {groupStart.has(i) && (
                      <tr><th colSpan={rows.length + 1} scope="colgroup" className="sticky left-0 bg-surface pb-1 pt-3 text-left text-[11px] font-semibold uppercase tracking-wider text-muted">
                        {groups.find((g) => g.start === i)?.name}
                      </th></tr>
                    )}
                    <tr>
                      <RowHeader row={r} level={data.level} marked={inResult.has(r.id)} selected={r.id === selectedRow}
                        open={() => { setModule(r.id); setCell(null); }} />
                      {rows.map((c, j) => {
                        const x = cells.get(cellKey(r.id, c.id));
                        return (
                          <td key={c.id} className={`border border-line/40 p-0 ${groupStart.has(j) && j > 0 ? "border-l-2 border-l-line-strong" : ""}`} style={{ width: CELL, height: CELL }}>
                            {r.id === c.id ? <div className="h-full w-full bg-raised/60" aria-hidden /> : x ? (
                              <button type="button" aria-label={cellText(x, r.name, c.name)} title={cellText(x, r.name, c.name)}
                                onClick={() => setCell(x)}
                                className={`relative block h-full w-full outline-offset-[-2px] hover:outline hover:outline-2 hover:outline-ink ${cell === x ? "outline outline-2 outline-accent" : ""}`}
                                style={{ backgroundColor: `color-mix(in srgb, var(--ll-info) ${Math.round(shade(x.weight, max) * 100)}%, transparent)` }}>
                                {x.unresolved > 0 && <span aria-hidden className="absolute right-0 top-0 h-0 w-0 border-l-[7px] border-t-[7px] border-l-transparent border-t-danger" />}
                              </button>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {cell && <CellLinks cell={cell} from={name(cell.source)} to={name(cell.target)} close={() => setCell(null)} />}
      </div>
    </div>
  );
}

function RowHeader({ row, level, marked, selected, open }: { row: MatrixRow; level: "module" | "program"; marked: boolean; selected: boolean; open: () => void }) {
  return (
    <th scope="row" className={`sticky left-0 z-10 whitespace-nowrap bg-surface pr-2 text-left font-normal ${marked ? "shadow-[inset_3px_0_0_var(--ll-accent)]" : ""}`}>
      <span className="flex items-center gap-2 pl-2">
        <button type="button" onClick={() => selectEverywhere(row.id)} title={`Select ${row.name}`}
          className={`font-mono hover:underline ${selected ? "font-semibold text-accent-text" : marked ? "text-ink" : "text-muted"}`}>{row.name}</button>
        <span className="text-[11px] text-muted">{level === "module" ? `${row.size} ${row.size === 1 ? "program" : "programs"}` : `${row.size} ${row.size === 1 ? "line" : "lines"}`}</span>
        {level === "module" && (
          <button type="button" onClick={open} className="ml-auto rounded border border-line px-1.5 text-[11px] text-muted hover:text-ink" title={`Show the programs inside ${row.name}`}>Open</button>
        )}
      </span>
    </th>
  );
}

const KIND_TEXT = { calls: "calls", data: "reads data written by", unresolved: "may call (dynamic CALL)" };

/** The program-level links behind one cell, with their evidence. */
function CellLinks({ cell, from, to, close }: { cell: MatrixCell; from: string; to: string; close: () => void }) {
  const q = useQuery({ queryKey: qk.matrixLinks(cell.source, cell.target), queryFn: () => api.matrixLinks(cell.source, cell.target) });
  return (
    <aside aria-label="Links behind the selected cell" className="flex w-[340px] shrink-0 flex-col border-l border-line">
      <div className="flex items-start gap-2 border-b border-line px-3 py-2.5">
        <p className="text-[13px]"><span className="font-mono font-semibold">{from}</span> depends on <span className="font-mono font-semibold">{to}</span>
          <span className="block text-xs text-muted">{cell.weight} link{cell.weight === 1 ? "" : "s"}{cell.unresolved ? `, ${cell.unresolved} unresolved` : ""}</span></p>
        <button type="button" aria-label="Close" onClick={close} className="ml-auto text-muted hover:text-ink"><X className="h-4 w-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-3 py-2">
        {q.isPending && <SkeletonLines n={4} />}
        {q.isError && <LoadFailed what="the links" error={q.error} retry={() => void q.refetch()} />}
        <ul className="grid gap-2">
          {q.data?.map((l, i) => (
            <li key={i} className="text-[13px]">
              <button type="button" className="font-mono font-semibold hover:underline" onClick={() => selectEverywhere(l.fromId)}>{l.fromName}</button>
              {" "}<span className="text-muted">{KIND_TEXT[l.kind]}</span>{" "}
              <button type="button" className="font-mono font-semibold hover:underline" onClick={() => selectEverywhere(l.toId)}>{l.toName}</button>
              {l.via && <span className="text-muted"> via <span className="font-mono">{l.via}</span></span>}
              <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                <ConfidenceChip c={l.confidence} />{l.evidence && <span className="font-mono">{l.evidence}</span>}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
