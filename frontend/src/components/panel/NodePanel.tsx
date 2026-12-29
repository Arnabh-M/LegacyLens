import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Copy, Crosshair, FolderClosed, FolderOpen, FolderTree, MoreHorizontal, Network, ShieldCheck, Waypoints, X } from "lucide-react";

import { errorText } from "../../api/client";
import { api, qk } from "../../api/endpoints";
import type { NodeDetail } from "../../api/types";
import { useExplainPrefs } from "../../store/explain";
import { useGraph } from "../../store/graph";
import { useImpact } from "../../store/impact";
import { useSession } from "../../store/session";
import { LABELS, displayName, namesFor } from "../../theme/labels";
import { TraceDataFlowButton } from "../dataflow/DataFlowTab";
import { ExplanationPanel } from "../explain/ExplanationPanel";
import { isCompound } from "../graph/model";
import { EXPANDABLE, type GraphActions } from "../graph/useGraphActions";
import { TRACEABLE, startImpact } from "../impact/start";
import { RecoveryGuide } from "../recovery/RecoveryGuide";
import { Button } from "../ui/Button";
import { Term } from "../ui/Term";
import { Skeleton } from "../ui/Toaster";
import { Neighbours, classifyConnections, type ConnectionBucket } from "./Neighbours";
import { RiskBadge, RiskBreakdown } from "./RiskBreakdown";
import { SourceViewer } from "./SourceViewer";
import { useDfAvailable } from "../dataflow/api";
import { DATA_FLOW_UI } from "../dataflow/store";
import { UI_SCHEMATIC } from "../../theme/flags";
import { formatMcpContext } from "./mcp";
import { summarize } from "./summary";

type InspectorTab = "overview" | "connections" | "source" | "properties";

/** Strip leaked COBOL header copyright boilerplate at display time without modifying summary.ts. */
function cleanSummary(text: string): string {
  return text
    .replace(/\bcopyright\s*(\(c\))?[^.]{0,80}?all\s+rights\s+reserved\.?/gi, "")
    .replace(/\ball\s+rights\s+reserved\.?/gi, "")
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

export function NodePanel({ id, actions, hideClose = false }: { id: string; actions: GraphActions; hideClose?: boolean }) {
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
  return <Detail d={q.data} actions={actions} onClose={() => select(null)} hideClose={hideClose} />;
}

function Detail({ d, actions, onClose, hideClose }: { d: NodeDetail; actions: GraphActions; onClose: () => void; hideClose: boolean }) {
  const role = useSession((s) => s.role) ?? "architect";
  const explainAuto = useExplainPrefs((s) => s.auto);
  const open = useGraph((s) => isCompound(s.view, d.node.id));
  const onMap = useGraph((s) => Boolean(s.view.nodes[d.node.id]));
  const focusOn = useGraph((s) => s.focusOn);
  const mapProps = useGraph((s) => s.view.nodes[d.node.id]?.props);
  const impactOn = useImpact((s) => s.params !== null);
  const impactStart = useImpact((s) => s.params?.startId);
  const [mcpCopied, setMcpCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<InspectorTab>("overview");
  const [connBucket, setConnBucket] = useState<ConnectionBucket>("all");
  const nbQuery = useQuery({ queryKey: qk.neighbors(d.node.id), queryFn: () => api.neighbors(d.node.id, 60) });
  const nb = useMemo(
    () => classifyConnections(d.node.id, nbQuery.data?.nodes ?? [], nbQuery.data?.edges ?? []),
    [nbQuery.data, d.node.id],
  );
  const connTotal = nbQuery.data?.totalAvailable ?? nb.total;
  useEffect(() => { setTab("overview"); setConnBucket("all"); setMenuOpen(false); }, [d.node.id]);
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: MouseEvent) => { if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setMenuOpen(false); } };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey, true); };
  }, [menuOpen]);

  const { card } = d;
  // The map's copy may carry aggregates (riskMax, programCount) that the detail call doesn't.
  const node = { ...d.node, props: { ...mapProps, ...d.node.props } };
  const m = LABELS[node.label];
  const risk = card?.risk;
  const where = [node.props.domain, node.props.module, node.props.program, node.props.copybook, node.props.table]
    .filter((x): x is string => typeof x === "string");
  const hasSourceOrOps = Boolean(d.source) || node.label === "Job" || node.label === "Program";
  const sourceOpsCount = (d.source ? 1 : 0) + (node.label === "Job" || node.label === "Program" ? 1 : 0);
  const canImpact = TRACEABLE.has(node.label) && impactStart !== node.id;
  const dfAvailable = useDfAvailable();
  const canTraceVar = (node.label === "Field" || node.label === "Program") && DATA_FLOW_UI && UI_SCHEMATIC && dfAvailable;
  const canToggleGroup = EXPANDABLE.has(node.label) && onMap && !impactOn;
  const showMapAction = () => {
    if (impactOn) { useImpact.getState().exit(); void actions.reveal(node.id); }
    else if (onMap) focusOn([node.id]);
    else void actions.reveal(node.id);
  };
  const mapActionLabel = impactOn || !onMap ? "Show on map" : "Focus";
  // Promote the 2 highest-priority actions directly; everything else lives cleanly in the ... menu.
  const primarySlot: "impact" | "group" | "map" = canImpact ? "impact" : canToggleGroup ? "group" : "map";
  const secondarySlot: "trace" | "group" | "map" | null = canTraceVar
    ? "trace"
    : primarySlot === "impact"
      ? (canToggleGroup ? "group" : "map")
      : primarySlot === "group"
        ? "map"
        : null;
  const copyMcp = async () => {
    try {
      await navigator.clipboard.writeText(formatMcpContext(d));
      setMcpCopied(true);
      window.setTimeout(() => setMcpCopied(false), 1800);
    } catch { /* clipboard blocked */ }
  };
  const summaryText = cleanSummary(summarize(node));
  const theme = useSession((s) => s.theme);
  const Icon = m.icon;
  const badgeText = node.label === "Program"
    ? "COBOL Program"
    : node.label === "Field"
      ? (typeof node.props.pic === "string" ? `Field · ${node.props.pic}` : "Field · PIC")
      : namesFor(node.label, role).primary;

  return (
    <div key={node.id} className="sx-tab-in flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-line bg-surface px-4 pt-4">
        <header>
          <div className="flex items-center gap-2">
            <div className="flex flex-1 flex-wrap items-center gap-1.5">
              <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-raised px-2.5 text-xs font-medium"
                style={{ color: m.color[theme] }}>
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="text-ink">{badgeText}</span>
              </span>
              {risk && <RiskBadge score={risk.score} band={risk.band} />}
            </div>
            {!hideClose && (
              <button type="button" onClick={onClose} aria-label="Close details (Esc)" className="text-muted hover:text-ink">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <h2 className={`mt-2.5 break-words text-[20px] font-bold tracking-tight ${m.mono ? "font-mono text-[18px]" : ""}`}>
            {displayName(node.label, node.name, role)}
          </h2>
          {where.length > 0 && <p className="mt-0.5 text-[12.5px] text-muted">{where.join(" › ")}</p>}
        </header>

        <div className="mt-3 flex w-full min-w-0 items-center gap-1.5">
          {primarySlot === "impact" && (
            <Button size="sm" tone="primary" className="shrink-0 whitespace-nowrap !px-2.5 !py-1.5 !text-xs" onClick={() => void startImpact(node.id)}
              title={node.label === "Field" ? "What breaks if this changes? (I)" : "Trace everything this could break (I)"}>
              <Waypoints className="h-3.5 w-3.5 shrink-0" /> Show impact
            </Button>
          )}
          {primarySlot === "group" && (
            <Button size="sm" tone="primary" className="shrink-0 whitespace-nowrap !px-2.5 !py-1.5 !text-xs" onClick={() => void actions.toggle(node.id)}>
              {open ? <FolderClosed className="h-3.5 w-3.5 shrink-0" /> : <FolderOpen className="h-3.5 w-3.5 shrink-0" />}
              {open ? "Close group" : "Open group"}
            </Button>
          )}
          {primarySlot === "map" && (
            <Button size="sm" tone="primary" className="shrink-0 whitespace-nowrap !px-2.5 !py-1.5 !text-xs" onClick={showMapAction}>
              <Crosshair className="h-3.5 w-3.5 shrink-0" /> {mapActionLabel}
            </Button>
          )}

          {secondarySlot === "trace" && node.label === "Field" && <TraceDataFlowButton fieldUid={node.id} />}
          {secondarySlot === "trace" && node.label === "Program" && <TraceDataFlowButton programName={node.name} />}
          {secondarySlot === "group" && (
            <Button size="sm" tone="ghost" className="min-w-0 border border-line bg-raised !px-2 !py-1.5 !text-xs" onClick={() => void actions.toggle(node.id)}>
              {open ? <FolderClosed className="h-3.5 w-3.5 shrink-0" /> : <FolderOpen className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{open ? "Close group" : "Open group"}</span>
            </Button>
          )}
          {secondarySlot === "map" && (
            <Button size="sm" tone="ghost" className="min-w-0 border border-line bg-raised !px-2 !py-1.5 !text-xs" onClick={showMapAction}>
              <Crosshair className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{mapActionLabel}</span>
            </Button>
          )}

          <div ref={menuRef} className="relative ml-auto flex shrink-0 items-center gap-1">
            {mcpCopied && (
              <span role="status" aria-live="polite" className="inline-flex items-center gap-1 whitespace-nowrap text-[11.5px] font-medium text-ok">
                <Check className="h-3.5 w-3.5 shrink-0" aria-hidden /> Copied
              </span>
            )}
            <Button size="sm" tone="ghost" className="shrink-0 !px-2" aria-haspopup="menu" aria-expanded={menuOpen}
              aria-label="More node actions" title="More actions" onClick={() => setMenuOpen((v) => !v)}>
              <MoreHorizontal className="h-4 w-4" />
            </Button>
            {menuOpen && (
              <div role="menu" aria-label="Node actions"
                className="ll-panel sx-pop-in absolute right-0 top-9 z-40 w-52 border border-line-strong bg-surface p-1 shadow-lg">
                {canToggleGroup && primarySlot !== "group" && secondarySlot !== "group" && (
                  <button type="button" role="menuitem"
                    onClick={() => { setMenuOpen(false); void actions.toggle(node.id); }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink hover:bg-raised">
                    {open ? <FolderClosed className="h-3.5 w-3.5 shrink-0" /> : <FolderOpen className="h-3.5 w-3.5 shrink-0" />}
                    {open ? "Close group" : "Open group"}
                  </button>
                )}
                {!impactOn && (
                  <button type="button" role="menuitem" disabled={!onMap}
                    onClick={() => { setMenuOpen(false); void actions.showConnections(node.id); }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink hover:bg-raised disabled:opacity-45">
                    <Network className="h-3.5 w-3.5 shrink-0" /> Show connections
                  </button>
                )}
                {primarySlot !== "map" && secondarySlot !== "map" && (
                  <button type="button" role="menuitem"
                    onClick={() => { setMenuOpen(false); showMapAction(); }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink hover:bg-raised">
                    <Crosshair className="h-3.5 w-3.5 shrink-0" /> {mapActionLabel}
                  </button>
                )}
                <button type="button" role="menuitem"
                  onClick={() => { setMenuOpen(false); void copyMcp(); }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] text-ink hover:bg-raised">
                  <Copy className="h-3.5 w-3.5 shrink-0" /> Copy MCP Context
                </button>
              </div>
            )}
          </div>
        </div>

        <div role="tablist" aria-label="Inspector sections" className="mt-3 flex flex-nowrap items-center justify-between gap-1 border-t border-line/60 pt-1">
          {([
            ["overview", "Overview", "Overview"],
            ["connections", "Links", "Connections"],
            ["source", "Source", "Source & Ops"],
            ["properties", "Props", "Properties"],
          ] as const).map(([idTab, label, fullTitle]) => {
            const active = tab === idTab;
            return (
              <button
                key={idTab}
                type="button"
                role="tab"
                title={fullTitle}
                aria-label={fullTitle}
                aria-selected={active}
                onClick={() => { setTab(idTab); if (idTab === "connections") setConnBucket("all"); }}
                className={`-mb-px inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-b-2 px-1.5 py-2 text-[12px] font-semibold transition-colors ${
                  active ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
                }`}
              >
                <span>{label}</span>
                {idTab === "connections" && connTotal > 0 && (
                  <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full border border-line bg-raised px-1 font-mono text-[10px] text-ink">
                    {connTotal}
                  </span>
                )}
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

      <div key={tab} className="sx-tab-in min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
        <div className="flex flex-col gap-5">
        {tab === "overview" && (
          <>
            {!explainAuto && summaryText && <p className="leading-relaxed">{summaryText}</p>}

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

            <section aria-label="Neighborhood summary" className="rounded-lg border border-line bg-raised/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="ll-section !mb-0">Neighborhood</h3>
                {connTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => { setConnBucket("all"); setTab("connections"); }}
                    className="text-[11.5px] font-medium text-muted hover:text-ink"
                  >
                    Explore all {connTotal} →
                  </button>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => { setConnBucket("upstream"); setTab("connections"); }}
                  className="inline-flex items-center gap-1 rounded-md border border-info/30 bg-info/10 px-2.5 py-1 text-[11.5px] font-medium text-info transition-colors hover:border-info/60"
                >
                  <ArrowLeft className="h-3 w-3 shrink-0" aria-hidden />
                  <span className="font-mono font-semibold">{nb.upstream.length}</span>
                  <span>Upstream</span>
                </button>
                {nb.inside.length > 0 && (
                  <button
                    type="button"
                    onClick={() => { setConnBucket("inside"); setTab("connections"); }}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-surface px-2.5 py-1 text-[11.5px] font-medium text-ink transition-colors hover:border-line-strong"
                  >
                    <FolderTree className="h-3 w-3 shrink-0 text-accent-text" aria-hidden />
                    <span>Inside</span>
                    <span className="font-mono font-semibold">({nb.inside.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => { setConnBucket("downstream"); setTab("connections"); }}
                  className="inline-flex items-center gap-1 rounded-md border border-warn/30 bg-warn/10 px-2.5 py-1 text-[11.5px] font-medium text-warn transition-colors hover:border-warn/60"
                >
                  <span className="font-mono font-semibold">{nb.downstream.length}</span>
                  <span>Downstream</span>
                  <ArrowRight className="h-3 w-3 shrink-0" aria-hidden />
                </button>
              </div>
            </section>
          </>
        )}

        {tab === "connections" && (
          <Neighbours id={node.id} actions={actions} nodeLabel={node.label} initialBucket={connBucket} />
        )}

        {tab === "source" && (
          <div className="flex flex-col gap-4">
            {d.source ? (
              <SourceViewer detail={d} />
            ) : (
              <p className="rounded-[10px] border border-line bg-raised p-3.5 text-xs text-muted">
                No local COBOL source snippet is attached to this node.
              </p>
            )}

            <RecoveryGuide key={`rg-${node.id}`} id={node.id} label={node.label} />

            <section className="rounded-[10px] border border-line bg-raised p-3.5 text-[12px]">
              <div className="flex items-center gap-1.5 font-semibold text-ink">
                <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden />
                <span>legacylens-mcp Agent Safety Gate</span>
              </div>
              <p className="mt-1.5 leading-relaxed text-muted">
                Use <b>… → Copy MCP Context</b> above to share grounded context with your IDE coding agent. Read-only tools
                (<span className="font-mono">get_grounded_context</span>, <span className="font-mono">get_impact_and_blindspots</span>,{" "}
                <span className="font-mono">check_change_gate</span>) automatically instruct agents to pause for human
                verification on Tier 3 or unresolved calls.
              </p>
            </section>
          </div>
        )}

        {tab === "properties" && (
          <section>
            <h3 className="ll-section">Properties</h3>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-[12.5px]">
              <dt className="text-muted">id</dt><dd className="break-all font-mono">{node.id}</dd>
              {typeof node.props.communityId === "number" && (
                <div className="contents">
                  <dt className="flex items-center gap-1 text-muted">Cluster <Term k="Community" /></dt>
                  <dd className="font-mono">community {node.props.communityId}</dd>
                </div>
              )}
              {Object.entries(node.props)
                .filter(([k]) => k !== "communityId" && (!k.startsWith("risk") || k === "riskScore" || k === "riskBand"))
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
