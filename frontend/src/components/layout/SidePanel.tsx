import { MousePointerClick, Play, Search } from "lucide-react";

import { useGraph } from "../../store/graph";
import { useSession } from "../../store/session";
import { useTour } from "../../store/tour";
import type { GraphActions } from "../graph/useGraphActions";
import { NodePanel } from "../panel/NodePanel";
import { SEARCH_ID } from "../search/SearchBox";
import { Button } from "../ui/Button";
import { Kbd } from "../ui/TypeBadge";

export const PANEL_WIDTH = 392;

export function SidePanel({ actions }: { actions: GraphActions }) {
  const selected = useGraph((s) => s.selected);
  return (
    <aside aria-label="Details" id="details" tabIndex={-1} data-tour="details" className="ll-panel absolute bottom-4 right-4 top-4 z-20 overflow-y-auto"
      style={{ width: PANEL_WIDTH }}>
      {selected ? <NodePanel key={selected} id={selected} actions={actions} /> : <Nothing />}
    </aside>
  );
}

function Step({ n }: { n: number }) {
  return (
    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent text-[11px] font-bold text-on-accent">{n}</span>
  );
}

/** The empty state always says what to do next (it doubles as the first-visit "Start here"). */
function Nothing() {
  const conn = useSession((s) => s.connection);
  const s = conn?.schema;
  const count = (name: string) => s?.labels.find((l) => l.name === name)?.count ?? 0;
  return (
    <div className="flex flex-col gap-5 p-5">
      <section aria-labelledby="start-here" className="rounded-xl border border-line border-l-[3px] border-l-accent bg-raised/60 p-4">
        <p className="ll-section">Start here · 3 steps</p>
        <h2 id="start-here" className="text-lg font-bold">You're looking at the whole bank</h2>
        <ol className="mt-3 grid gap-2.5 text-[13px]">
          <li className="flex gap-2.5"><Step n={1} />
            <span>Each bubble is a <b>business area</b>. Bigger means more programs; a red glow means a high-risk program inside.</span></li>
          <li className="flex gap-2.5"><Step n={2} />
            <span><MousePointerClick className="inline h-3.5 w-3.5 text-accent-text" aria-hidden /> <b>Double-click</b> a bubble to open it, and again to go deeper: area → group → program → steps.</span></li>
          <li className="flex gap-2.5"><Step n={3} />
            <span><b>Click</b> a program to see why it is risky to change. Or press <Kbd>/</Kbd> <Search className="inline h-3.5 w-3.5 text-accent-text" aria-hidden /> to search.</span></li>
        </ol>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button tone="primary" size="sm" onClick={() => useTour.getState().open(1)}><Play className="h-4 w-4" /> Take the 60-second tour</Button>
          <Button size="sm" onClick={() => document.getElementById(SEARCH_ID)?.focus()}>Search</Button>
        </div>
      </section>
      <p className="text-[13px] leading-relaxed text-muted">
        Select anything on the map to see what it is in plain English, how risky it is to change and why, and everything it connects to.
      </p>
      {s && (
        <section>
          <p className="ll-section">In this database</p>
          <dl className="grid grid-cols-2 gap-2 text-[13px]">
            {[["Business areas", count("Domain")], ["Program groups", count("Module")], ["COBOL programs", count("Program")],
              ["Data items", count("Field")], ["DB2 tables", count("Table")], ["Scheduled jobs", count("Job")]].map(([k, v]) => (
              <div key={k} className="rounded-[10px] border border-line bg-raised px-3 py-2">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="text-base font-bold">{Number(v).toLocaleString("en-US")}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
    </div>
  );
}
