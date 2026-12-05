import type { AnswerTable as Table, TableCell } from "../../api/types";
import { useAsk } from "../../store/ask";
import { useGraph } from "../../store/graph";

/** An AI-written query's result exactly as it came back: its columns and rows. Node cells are
 * buttons that select the node and bring it into view on the answer map. */
export function AnswerTable({ table }: { table: Table }) {
  return (
    <div className="overflow-auto px-3 py-2">
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr>{table.columns.map((c) => <th key={c} scope="col" className="sticky top-0 border-b border-line bg-surface px-2 py-1.5 text-left font-mono text-xs text-muted">{c}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((row, i) => (
            <tr key={i} className="border-b border-line/50">
              {row.map((cell, j) => <td key={j} className={`px-2 py-1 align-top ${typeof cell === "number" ? "text-right tabular-nums" : ""}`}><Cell v={cell} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {table.rows.length === 0 && <p className="p-3 text-[13px] text-muted">No rows.</p>}
    </div>
  );
}

function Cell({ v }: { v: TableCell }) {
  if (v === null) return <span className="text-muted">–</span>;
  if (Array.isArray(v)) return <>{v.map((x, i) => <span key={i}>{i > 0 && ", "}<Cell v={x} /></span>)}</>;
  if (typeof v === "object") {
    if ("id" in v && typeof v.id === "string") {
      const id = v.id;
      return (
        <button type="button" className="font-mono font-semibold text-accent-text hover:underline"
          onClick={() => { useGraph.getState().select(id); useAsk.getState().focusOn([id]); }}>{String(v.name)}</button>
      );
    }
    return <span className="font-mono text-xs">{JSON.stringify(v)}</span>;
  }
  return <span className={typeof v === "string" ? "" : "font-mono"}>{String(v)}</span>;
}
