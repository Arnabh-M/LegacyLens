import { CircleHelp, ClipboardCheck, ListTree, PlayCircle } from "lucide-react";
import { useEffect, useState } from "react";

import type { FieldImpactResult, GraphNode } from "../../api/types";
import { useGraph } from "../../store/graph";
import { isFieldMode, useImpact } from "../../store/impact";
import { useSession } from "../../store/session";
import { LABELS, displayName, namesFor } from "../../theme/labels";
import { Term } from "../ui/Term";
import { Tech } from "../ui/TypeBadge";
import { ActionBuckets, useActionFocus } from "./ActionPlan";
import { byHop, candidates } from "./summary";
import { VerifiedCalls, VerifyCall } from "./VerifyCall";

type Tab = "actions" | "scope" | "affected" | "unresolved";

/** Select an item everywhere (side panel) and bring it into view on the impact map. */
function pick(id: string) {
  useGraph.getState().select(id);
  useImpact.getState().focusOn([id]);
}

export function ImpactTabs() {
  const p = useImpact((s) => s.params);
  const unresolved = useImpact((s) => s.unresolved);
  const result = useImpact((s) => s.result) as FieldImpactResult | null;
  const field = isFieldMode(p);
  const actions = { id: "actions" as const, label: "Action plan", icon: ClipboardCheck };
  const tabs: { id: Tab; label: string; icon: typeof ListTree; count?: number }[] = field
    ? [actions,
       { id: "scope", label: "Test scope", icon: PlayCircle, count: result?.testScope?.length },
       { id: "affected", label: "Reached", icon: ListTree },
       { id: "unresolved", label: "Couldn't resolve", icon: CircleHelp, count: unresolved.length }]
    : [actions,
       { id: "affected", label: "Reached", icon: ListTree },
       { id: "unresolved", label: "Couldn't resolve", icon: CircleHelp, count: unresolved.length }];
  const [tab, setTab] = useState<Tab>(tabs[0]!.id);
  useEffect(() => { if (!tabs.some((t) => t.id === tab)) setTab(tabs[0]!.id); }, [field]); // eslint-disable-line react-hooks/exhaustive-deps
  // A click on a count in the action bar opens the plan.
  const focus = useActionFocus((s) => s.n);
  useEffect(() => { if (focus) setTab("actions"); }, [focus]);

  return (
    <div className="flex h-full flex-col">
      <div role="tablist" aria-label="Impact details" className="flex shrink-0 gap-1 overflow-x-auto border-b border-line px-3 pt-2" style={{ scrollbarWidth: "none" }}>
        {tabs.map(({ id, label, icon: Icon, count }) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
            className={`-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 py-1.5 text-[13px] ${tab === id ? "border-accent font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`}>
            <Icon className={`hidden h-3.5 w-3.5 xl:inline ${id === "unresolved" && count ? "text-danger" : ""}`} aria-hidden /> {label}
            {count !== undefined && <span className={`rounded-full px-1.5 text-[11px] ${id === "unresolved" && count ? "bg-danger/15 text-danger" : "bg-raised text-muted"}`}>{count}</span>}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
        {tab === "actions" && <ActionBuckets />}
        {tab === "scope" && <Scope />}
        {tab === "affected" && <Affected />}
        {tab === "unresolved" && <Unresolved />}
      </div>
    </div>
  );
}

function Scope() {
  const result = useImpact((s) => s.result) as FieldImpactResult | null;
  if (!result?.testScope) return <Waiting what="the test scope" />;
  if (!result.testScope.length) return <p className="text-muted">No scheduled job or screen action runs an affected program.</p>;
  return (
    <div className="grid gap-2">
      <p className="text-[13px] text-muted">Re-run these after the change: they start at least one affected program.</p>
      <ul className="grid gap-1.5 sm:grid-cols-2">
        {result.testScope.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => pick(s.id)} className="w-full rounded-[10px] border border-line bg-raised px-3 py-2 text-left hover:border-line-strong">
              <span className="flex items-center gap-2 font-mono font-semibold">{s.name} <Tech>{namesFor(s.label, "architect").primary}</Tech></span>
              <span className="block text-xs text-muted">{s.schedule ?? "Online"} · runs {s.programs.join(", ")}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Affected() {
  const nodes = useImpact((s) => s.nodes);
  const startId = useImpact((s) => s.params?.startId ?? "");
  const role = useSession((s) => s.role) ?? "architect";
  const groups = byHop(Object.values(nodes), startId);
  if (!groups.length) return <Waiting what="the first hop" />;
  return (
    <div className="grid gap-3">
      {groups.map(([hop, ns]) => (
        <section key={hop}>
          <h3 className="ll-section">Hop {hop} · {ns.length}</h3>
          <div className="flex flex-wrap gap-1.5">
            {ns.map((n) => <NodeChip key={n.id} n={n} role={role} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

function NodeChip({ n, role }: { n: GraphNode; role: "business" | "architect" | "developer" }) {
  const theme = useSession((s) => s.theme);
  const Icon = LABELS[n.label].icon;
  const dir = n.direction === "upstream" ? "border-info/50" : "border-accent/50";
  return (
    <button type="button" onClick={() => pick(n.id)} title={`${namesFor(n.label, role).primary}${n.direction ? ` · ${n.direction}` : ""}`}
      className={`inline-flex items-center gap-1 rounded-full border bg-raised px-2 py-0.5 text-[12px] hover:bg-surface ${dir}`}>
      <Icon className="h-3 w-3" style={{ color: LABELS[n.label].color[theme] }} aria-hidden />
      <span className={LABELS[n.label].mono ? "font-mono" : ""}>{displayName(n.label, n.name, role)}</span>
    </button>
  );
}

function Unresolved() {
  const unresolved = useImpact((s) => s.unresolved);
  const verified = useImpact((s) => s.verified);
  const edges = useImpact((s) => s.edges);
  const nodes = useImpact((s) => s.nodes);
  const status = useImpact((s) => s.status);
  if (!unresolved.length)
    return status === "running" ? <Waiting what="the unresolved calls" />
      : <div className="grid gap-3"><p className="text-muted">Every call in this result was resolved. Nothing is hidden.</p><VerifiedCalls calls={verified} /></div>;
  return (
    <div className="grid gap-2">
      <p className="flex items-center gap-1.5 text-[13px] text-muted">
        We couldn't work out where these calls go, so they may reach more than the map shows. We list them instead of guessing: check each one in the source. <Term k="Unknown" />
      </p>
      <ul className="grid gap-1.5">
        {unresolved.map((u) => {
          const target = nodes[edges[u.edgeId]?.target ?? ""];
          const maybe = candidates(target);
          const reason = typeof target?.props.reason === "string" ? target.props.reason : "";
          return (
            <li key={u.edgeId} className="grid gap-1.5">
              <button type="button" onClick={() => target && pick(target.id)}
                className="w-full rounded-[10px] border border-danger/40 bg-raised px-3 py-2 text-left hover:border-danger">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold">{u.from}</span>
                  <span className="font-mono text-danger">{u.hint}</span>
                  <Tech>{u.kind.replace("_", " ")}</Tech>
                  <span className="ml-auto font-mono text-xs text-muted">{u.evidence}</span>
                </span>
                {reason && <span className="mt-0.5 block text-xs text-muted">{reason}</span>}
                <span className="mt-0.5 block text-xs">
                  {maybe.length ? <>Possible targets: <span className="font-mono">{maybe.join(", ")}</span></> : <span className="text-muted">No candidate found statically.</span>}
                </span>
              </button>
              {status === "done" && target && <VerifyCall call={u} unknownId={target.id} candidates={maybe} />}
            </li>
          );
        })}
      </ul>
      <VerifiedCalls calls={verified} />
    </div>
  );
}

function Waiting({ what }: { what: string }) {
  const status = useImpact((s) => s.status);
  return <p className="text-muted">{status === "running" ? `Working out ${what}…` : status === "cancelled" ? "Stopped before this part arrived. Run it again to see it." : "Nothing here."}</p>;
}
