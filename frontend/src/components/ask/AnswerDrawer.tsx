import { ChevronDown, ChevronUp, MessageSquareText, Waypoints, X } from "lucide-react";
import { useState } from "react";

import type { AnswerRow } from "../../api/types";
import { useAsk } from "../../store/ask";
import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { LABELS, displayName } from "../../theme/labels";
import { ExplanationPanel } from "../explain/ExplanationPanel";
import { startImpact, TRACEABLE } from "../impact/start";
import { RiskBadge } from "../panel/RiskBreakdown";
import { ANSWER_EXPORTS } from "../report/exports";
import { ExportMenu } from "../report/ExportMenu";
import { HonestyMeter } from "../ui/HonestyMeter";
import { Button } from "../ui/Button";
import { Tech } from "../ui/TypeBadge";
import { AnswerTable } from "./AnswerTable";
import { FollowUps } from "./FollowUps";

/** Select a result everywhere (side panel) and bring it into view on the answer map. */
function show(id: string) {
  useGraph.getState().select(id);
  useAsk.getState().focusOn([id]);
}

/** The answer drawer: the one-line answer, every result as a list, and what to do next. */
export function AnswerDrawer({ left, right, height, open, onToggle }: {
  left: number; right: number; height: number; open: boolean; onToggle: () => void;
}) {
  const answer = useAsk((s) => s.answer);
  const question = useAsk((s) => s.question);
  const close = useAsk((s) => s.close);
  const [view, setView] = useState<"list" | "table" | null>(null);
  const role = useSession((s) => s.role) ?? "architect";
  if (!answer) return null;
  const anchor = answer.anchor;
  const canTrace = anchor && TRACEABLE.has(anchor.label);
  const ms = answer.params._ms;
  const shown = view ?? (answer.rows.length === 0 && answer.table ? "table" : "list");
  const explainIds = answer.rows.length ? answer.rows.map((r) => r.id).slice(0, 40)
    : answer.nodes.filter((n) => n.label !== "System").map((n) => n.id).slice(0, 40);

  return (
    <section aria-label="Answer" className="ll-panel ll-enter absolute bottom-4 z-20 flex flex-col overflow-hidden" style={{ left, right, height }}>
      <header className="flex h-[52px] shrink-0 items-center gap-3 border-b border-line px-4">
        <MessageSquareText className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
        <h2 className="min-w-0 truncate font-semibold">{answer.title} <span className="font-normal text-muted">· {answer.rows.length} result{answer.rows.length === 1 ? "" : "s"}</span></h2>
        {typeof ms === "number" && <span className="hidden shrink-0 text-xs text-muted xl:inline">{ms} ms</span>}
        <div className="ml-auto flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <ExportMenu items={ANSWER_EXPORTS} />
          {canTrace && (
            <Button size="sm" onClick={() => void startImpact(anchor.id)} title="Open the full impact map of the subject">
              <Waypoints className="h-4 w-4" /> Full impact of <span className="font-mono">{displayName(anchor.label, anchor.name, role)}</span>
            </Button>
          )}
          <Button size="sm" tone="ghost" onClick={onToggle} aria-expanded={open} aria-label={open ? "Shrink the drawer" : "Expand the drawer"}>
            {open ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
          </Button>
          <Button size="sm" onClick={close}><X className="h-4 w-4" /> Back to map</Button>
        </div>
      </header>
      {open && (
        <div className="flex min-h-0 flex-1">
          <div className="w-[290px] shrink-0 overflow-y-auto border-r border-line p-4">
            <p className="ll-section">Answer</p>
            <p className="text-[14px] leading-relaxed" aria-live="polite">{answer.answerSummary}</p>
            {answer.truncated && <p className="mt-2 text-xs text-warn">Only the first {answer.rows.length} are shown. Use Edit on the card to narrow or widen it.</p>}
            {answer.edges.length > 0 && <div className="mt-3"><HonestyMeter edges={answer.edges} /></div>}
            <FollowUps items={answer.followUps} />
            <p className="mt-3 text-xs text-muted">Click a result to see it on the map and its details on the right. Double-click one on the map for its full impact.</p>
            {explainIds.length > 0 && (
              <div className="mt-3">
                <ExplanationPanel key={`${answer.cypher}|${explainIds.join(",")}`} ids={explainIds} question={question} title="Explain this answer" />
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            {answer.table && (
              <div role="group" aria-label="Show results as" className="flex shrink-0 gap-1 border-b border-line px-3 py-1.5">
                {(["list", "table"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={shown === v} onClick={() => setView(v)}
                    className={`rounded-md px-2.5 py-0.5 text-xs font-semibold ${shown === v ? "bg-raised text-ink" : "text-muted hover:text-ink"}`}>
                    {v === "list" ? `Results · ${answer.rows.length}` : `Table · ${answer.table?.rows.length ?? 0} rows`}
                  </button>
                ))}
              </div>
            )}
            {shown === "table" && answer.table ? (
              <div className="min-h-0 flex-1 overflow-auto" aria-label="Result table"><AnswerTable table={answer.table} /></div>
            ) : (
              <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-2" aria-label="Results">
                {answer.rows.map((r) => <Row key={r.id} row={r} />)}
                {answer.rows.length === 0 && <li className="p-4 text-[13px] text-muted">Nothing matched. The answer on the left says why.</li>}
              </ul>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function Row({ row }: { row: AnswerRow }) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const selected = useGraph((s) => s.selected === row.id);
  const band = useAsk((s) => s.map.nodes[row.id]?.props.riskBand) as "low" | "medium" | "high" | undefined;
  const m = LABELS[row.label];
  const Icon = m.icon;
  return (
    <li>
      <button type="button" onClick={() => show(row.id)} aria-current={selected}
        className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-raised ${selected ? "bg-raised" : ""}`}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: m.color[theme] }} aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className={`font-semibold ${m.mono ? "font-mono text-[13px]" : ""}`}>{displayName(row.label, row.name, role)}</span>
            {row.hop > 0 && <Tech>hop {row.hop}</Tech>}
          </span>
          {row.note && <span className="block text-[13px] text-muted">{row.note}</span>}
        </span>
        {row.riskScore !== null && band && <span className="shrink-0"><RiskBadge score={row.riskScore} band={band} /></span>}
      </button>
    </li>
  );
}
