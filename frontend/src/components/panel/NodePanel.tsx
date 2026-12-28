import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Crosshair, FolderClosed, FolderOpen, Network, ShieldCheck, Waypoints, X } from "lucide-react";

import { errorText } from "../../api/client";
import { api, qk } from "../../api/endpoints";
import type { NodeDetail } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useImpact } from "../../store/impact";
import { useSession } from "../../store/session";
import { LABELS, displayName } from "../../theme/labels";
import { TraceDataFlowButton } from "../dataflow/DataFlowTab";
import { ExplanationPanel } from "../explain/ExplanationPanel";
import { isCompound } from "../graph/model";
import { EXPANDABLE, type GraphActions } from "../graph/useGraphActions";
import { TRACEABLE, startImpact } from "../impact/start";
import { RecoveryGuide } from "../recovery/RecoveryGuide";
import { Button } from "../ui/Button";
import { Term } from "../ui/Term";
import { Skeleton } from "../ui/Toaster";
import { Tech, TypeBadge } from "../ui/TypeBadge";
import { Neighbours } from "./Neighbours";
import { RiskBadge, RiskBreakdown } from "./RiskBreakdown";
import { SourceViewer } from "./SourceViewer";
import { formatMcpContext } from "./mcp";
import { summarize } from "./summary";

type InspectorTab = "overview" | "source" | "properties";

export function NodePanel({ id, actions }: { id: string; actions: GraphActions }) {
  const q = useQuery({ queryKey: qk.node(id), queryFn: () => api.node(id) });
  const select = useGraph((s) => s.select);
  if (q.isLoading) return <PanelSkeleton />;
  if (q.isError || !q.data)
    return (
      <div className="p-5">
        <p className="text-danger">{errorText(q.error)}</p>
        <Button className="mt-3" size="sm" onClick={() => void q.refetch()}>Try again</Button>
      </div>
    );
  return <Detail d={q.data} actions={actions} onClose={() => select(null)} />;
}

function Detail({ d, actions, onClose }: { d: NodeDetail; actions: GraphActions; onClose: () => void }) {
  const role = useSession((s) => s.role) ?? "architect";
  const open = useGraph((s) => isCompound(s.view, d.node.id));
  const onMap = useGraph((s) => Boolean(s.view.nodes[d.node.id]));
  const focusOn = useGraph((s) => s.focusOn);
  const mapProps = useGraph((s) => s.view.nodes[d.node.id]?.props);
  const impactOn = useImpact((s) => s.params !== null);
  const impactStart = useImpact((s) => s.params?.startId);
  const [mcpCopied, setMcpCopied] = useState(false);
  const [tab, setTab] = useState<InspectorTab>("overview");
  useEffect(() => setTab("overview"), [d.node.id]);

  const { card } = d;
  // The map's copy may carry aggregates (riskMax, programCount) that the detail call doesn't.
  const node = { ...d.node, props: { ...mapProps, ...d.node.props } };
  const m = LABELS[node.label];
  const risk = card?.risk;
  const where = [node.props.domain, node.props.module, node.props.program, node.props.copybook, node.props.table]
    .filter((x): x is string => typeof x === "string");
  const hasSourceOrOps = Boolean(d.source) || node.label === "Job" || node.label === "Program";
  const sourceOpsCount = (d.source ? 1 : 0) + (node.label === "Job" || node.label === "Program" ? 1 : 0);

  return (
    <div className="ll-enter flex flex-col">
      <div className="sticky top-0 z-20 border-b border-line bg-surface/95 px-5 pb-3 pt-4 backdrop-blur-sm">
        <header>
          <div className="flex items-start gap-2">
            <div className="flex flex-1 flex-wrap items-center gap-1.5">
              <TypeBadge label={node.label} />
              {risk && <RiskBadge score={risk.score} band={risk.band} />}
            </div>
            <button type="button" onClick={onClose} aria-label="Close details (Esc)" className="text-muted hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>
          <h2 className={`mt-2.5 break-words text-[20px] font-bold tracking-tight ${m.mono ? "font-mono text-[18px]" : ""}`}>
            {displayName(node.label, node.name, role)}
          </h2>
          {where.length > 0 && <p className="mt-0.5 text-[12.5px] text-muted">{where.join(" › ")}</p>}
        </header>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {TRACEABLE.has(node.label) && impactStart !== node.id && (
            <Button size="sm" tone="primary" onClick={() => void startImpact(node.id)} title="Trace everything this could break (I)">
              <Waypoints className="h-3.5 w-3.5" /> {node.label === "Field" ? "What breaks if this changes?" : "Show impact"}
            </Button>
          )}
          {node.label === "Field" && <TraceDataFlowButton fieldUid={node.id} />}
          <Button size="sm" tone="ghost" onClick={async () => {
            try {
              await navigator.clipboard.writeText(formatMcpContext(d));
              setMcpCopied(true);
              setTimeout(() => setMcpCopied(false), 1500);
            } catch { /* clipboard blocked */ }
          }}>
            {mcpCopied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
            {mcpCopied ? "Copied ✓" : "Copy MCP"}
          </Button>
        </div>

        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {EXPANDABLE.has(node.label) && onMap && !impactOn && (
            <Button size="sm" tone={open ? "secondary" : "ghost"} onClick={() => void actions.toggle(node.id)}>
              {open ? <FolderClosed className="h-3.5 w-3.5" /> : <FolderOpen className="h-3.5 w-3.5" />}
              {open ? "Close" : "Open"}
            </Button>
          )}
          {!impactOn && (
            <Button size="sm" tone="ghost" onClick={() => void actions.showConnections(node.id)} disabled={!onMap}>
              <Network className="h-3.5 w-3.5" /> Show connections
            </Button>
          )}
          <Button size="sm" tone="ghost" onClick={() => {
            if (impactOn) { useImpact.getState().exit(); void actions.reveal(node.id); }
            else if (onMap) focusOn([node.id]);
            else void actions.reveal(node.id);
          }}>
            <Crosshair className="h-3.5 w-3.5" /> {impactOn || !onMap ? "Show on map" : "Focus"}
          </Button>
        </div>

        <div role="tablist" aria-label="Inspector sections" className="-mb-3 mt-3 flex gap-4 border-t border-line/60 pt-1">
          {([
            ["overview", "Overview"],
            ["source", "Source & Ops"],
            ["properties", "Properties"],
          ] as const).map(([idTab, label]) => {
            const active = tab === idTab;
            return (
              <button
                key={idTab}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(idTab)}
                className={`inline-flex items-center gap-1.5 border-b-2 py-2 text-[12px] font-semibold transition-colors ${
                  active ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                {label}
                {idTab === "source" && hasSourceOrOps && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-line bg-raised px-1 font-mono text-[10px] text-ink"
                    title="COBOL source or batch recovery data available">
                    {sourceOpsCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div key={tab} className="ll-tab-in flex flex-col gap-5 p-5">
        {tab === "overview" && (
          <>
            <div>
              <p className="leading-relaxed">{summarize(node)}</p>
              {typeof node.props.communityId === "number" && (
                <p className="mt-2 flex items-center gap-1.5 text-xs text-muted">
                  Cluster <Tech>community {node.props.communityId}</Tech> <Term k="Community" />
                </p>
              )}
            </div>

            <ExplanationPanel key={node.id} ids={[node.id]} bring={(ids) => actions.bring(ids, node.id)} />

            {risk && <RiskBreakdown risk={risk} />}

            {card && (card.inputs.length > 0 || card.outputs.length > 0) && (
              <section>
                <h3 className="ll-section">Reads &amp; writes</h3>
                <div className="flex flex-wrap gap-1.5">
                  {card.inputs.filter((x) => !x.startsWith("field ")).map((t) => <Chip key={`r${t}`} tone="info">reads {t}</Chip>)}
                  {card.outputs.map((t) => <Chip key={`w${t}`} tone="warn">writes {t}</Chip>)}
                </div>
                {card.inputs.some((x) => x.startsWith("field ")) && (
                  <p className="mt-2 text-xs text-muted">
                    Data items used: <span className="font-mono">{card.inputs.filter((x) => x.startsWith("field ")).map((x) => x.slice(6)).join(", ")}</span>
                  </p>
                )}
              </section>
            )}
            {card && card.rules.length > 0 && (
              <section>
                <h3 className="ll-section">Business rules · {card.rules.length}</h3>
                <div className="flex flex-wrap gap-1.5">{card.rules.map((r) => <Chip key={r}>{r}</Chip>)}</div>
              </section>
            )}
            {card && card.jobs.length > 0 && (
              <section>
                <h3 className="ll-section">Started by</h3>
                <div className="flex flex-wrap gap-1.5">{card.jobs.map((j) => <Chip key={j}>{j}</Chip>)}</div>
              </section>
            )}

            <Neighbours id={node.id} actions={actions} />
          </>
        )}

        {tab === "source" && (
          <>
            {d.source ? (
              <SourceViewer detail={d} />
            ) : (
              <p className="rounded-[10px] border border-line bg-raised p-3 text-xs text-muted">
                No local COBOL source snippet is attached to this node.
              </p>
            )}

            <RecoveryGuide key={`rg-${node.id}`} id={node.id} label={node.label} />

            <section className="rounded-[10px] border border-line bg-raised p-3 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden />
                <span>legacylens-mcp Agent Safety Gate</span>
              </div>
              <p className="mt-1 leading-relaxed text-muted">
                Use <b>Copy MCP</b> above to share grounded context with your IDE coding agent. Read-only tools
                (<span className="font-mono">get_grounded_context</span>, <span className="font-mono">get_impact_and_blindspots</span>,{" "}
                <span className="font-mono">check_change_gate</span>) automatically instruct agents to pause for human
                verification on Tier 3 or unresolved calls.
              </p>
            </section>
          </>
        )}

        {tab === "properties" && (
          <section>
            <h3 className="ll-section">Properties</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[12.5px]">
              <dt className="text-muted">id</dt><dd className="break-all font-mono">{node.id}</dd>
              {Object.entries(node.props).filter(([k]) => !k.startsWith("risk") || k === "riskScore" || k === "riskBand")
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k}</dt>
                    <dd className="break-all font-mono">{Array.isArray(v) ? v.join(", ") : String(v)}</dd>
                  </div>
                ))}
            </dl>
          </section>
        )}
      </div>
    </div>
  );
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: "info" | "warn" }) {
  const c = tone === "info" ? "text-info" : tone === "warn" ? "text-warn" : "text-ink";
  return <span className={`rounded-full border border-line bg-raised px-2.5 py-0.5 font-mono text-[12px] ${c}`}>{children}</span>;
}

function PanelSkeleton() {
  return (
    <div className="grid gap-3 p-5" role="status" aria-busy="true" aria-label="Loading details">
      <Skeleton className="h-6 w-32" /><Skeleton className="h-7 w-48" /><Skeleton className="h-16" />
      <Skeleton className="h-4" /><Skeleton className="h-4" /><Skeleton className="h-4 w-2/3" />
    </div>
  );
}
