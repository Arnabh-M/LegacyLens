import { CircleHelp, ClipboardCheck, ListTree, PlayCircle } from "lucide-react";
import { useEffect, useState } from "react";

import type { ChangeTag, FieldImpactResult, GraphNode } from "../../api/types";
import { useGraph } from "../../store/graph";
import { isFieldMode, useImpact } from "../../store/impact";
import { useSession } from "../../store/session";
import { LABELS, displayName, namesFor } from "../../theme/labels";
import { Term } from "../ui/Term";
import { Tech } from "../ui/TypeBadge";
import { TAG_STYLE, TAG_TEXT, byHop, candidates, countTags } from "./summary";

type Tab = "checklist" | "scope" | "affected" | "unresolved";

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
  const tabs: { id: Tab; label: string; icon: typeof ListTree; count?: number }[] = field
    ? [{ id: "checklist", label: "Checklist", icon: ClipboardCheck, count: result?.checklist?.length },
       { id: "scope", label: "Test scope", icon: PlayCircle, count: result?.testScope?.length },
       { id: "affected", label: "Reached", icon: ListTree },
       { id: "unresolved", label: "Couldn't resolve", icon: CircleHelp, count: unresolved.length }]
    : [{ id: "affected", label: "Reached", icon: ListTree },
       { id: "unresolved", label: "Couldn't resolve", icon: CircleHelp, count: unresolved.length }];
  const [tab, setTab] = useState<Tab>(tabs[0]!.id);
  useEffect(() => { if (!tabs.some((t) => t.id === tab)) setTab(tabs[0]!.id); }, [field]); // eslint-disable-line react-hooks/exhaustive-deps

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
        {tab === "checklist" && <Checklist />}
        {tab === "scope" && <Scope />}
        {tab === "affected" && <Affected />}
        {tab === "unresolved" && <Unresolved />}
      </div>
    </div>
  );
}

function Checklist() {
  const result = useImpact((s) => s.result) as FieldImpactResult | null;
  const [only, setOnly] = useState<ChangeTag | null>(null);
  if (!result?.checklist) return <Waiting what="the checklist" />;
  const counts = countTags(result.checklist);
  const rows = result.checklist.filter((i) => !only || i.tag === only);
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {(Object.keys(TAG_TEXT) as ChangeTag[]).filter((t) => counts[t]).map((t) => (
          <button key={t} type="button" aria-pressed={only === t} title={TAG_TEXT[t].hint} onClick={() => setOnly(only === t ? null : t)}
            className={`rounded-full border px-2 py-0.5 font-semibold ${TAG_STYLE[t]} ${only === t ? "bg-raised" : ""}`}>
            {TAG_TEXT[t].label} · {counts[t]}
          </button>
        ))}
        <span className="text-muted">Programs that only include the copybook are listed apart from those that use the field.</span>
      </div>
      <table className="w-full text-left text-[13px]">
        <thead className="text-xs text-muted">
          <tr><th className="py-1 pr-3 font-medium">Action</th><th className="pr-3 font-medium">Program</th><th className="pr-3 font-medium">Why</th><th className="font-medium">Evidence</th></tr>
        </thead>
        <tbody>
          {rows.map((i) => (
            <tr key={i.id} className="cursor-pointer border-t border-line align-top hover:bg-raised" onClick={() => pick(i.id)}>
              <td className="py-1.5 pr-3"><span className={`whitespace-nowrap rounded-full border px-2 py-px text-[11px] font-semibold ${TAG_STYLE[i.tag]}`}>{TAG_TEXT[i.tag].label}</span></td>
              <td className="pr-3">
                <button type="button" className="font-mono font-semibold hover:text-accent-text" onClick={(e) => { e.stopPropagation(); pick(i.id); }}>{i.name}</button>
                {i.riskScore !== null && <span className="ml-1.5 text-xs text-muted">risk {i.riskScore}</span>}
                {i.confidence === "inferred" && <span className="ml-1.5 text-xs text-warn">inferred</span>}
              </td>
              <td className="pr-3 text-muted">{i.reason}</td>
              <td className="whitespace-nowrap font-mono text-xs text-muted">{i.evidence[0]}{i.evidence.length > 1 ? ` +${i.evidence.length - 1}` : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
  const edges = useImpact((s) => s.edges);
  const nodes = useImpact((s) => s.nodes);
  const status = useImpact((s) => s.status);
  if (!unresolved.length)
    return status === "running" ? <Waiting what="the unresolved calls" />
      : <p className="text-muted">Every call in this result was resolved. Nothing is hidden.</p>;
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
            <li key={u.edgeId}>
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
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Waiting({ what }: { what: string }) {
  const status = useImpact((s) => s.status);
  return <p className="text-muted">{status === "running" ? `Working out ${what}…` : status === "cancelled" ? "Stopped before this part arrived. Run it again to see it." : "Nothing here."}</p>;
}
