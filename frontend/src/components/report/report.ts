// The Markdown exports (BUILD_PLAN 13.1 "Export report", 15 Phase 8; D-064). Pure and unit-tested.
//
// Built in the browser from the result already on screen: what you export is exactly what you
// looked at (same settings, same items, same evidence), with no second query.

import type {
  ActionItem, ActionPlan, ApprovalTier, ChecklistItem, FieldImpactResult, GraphEdge, GraphNode,
  ImpactSummaryEvent, NodeLabel, ScopeItem, UnresolvedCall, VerifiedCall,
} from "../../api/types";
import { LABEL_ORDER, REL_TEXT, displayName, namesFor, type Role } from "../../theme/labels";
import { BUCKETS, BUCKET_TEXT, itemsIn, tierText } from "../impact/actions";
import { honesty, TAG_TEXT } from "../impact/summary";
import { reachConfidence, whereItLives } from "../lenses/result";
import { blocks, code, esc, heading, plural, stamp, table } from "./markdown";

export interface ImpactReportInput {
  params: {
    startId: string; startLabel: NodeLabel; startName: string; direction: string; depth: number;
    includeInferred: boolean; changeType: string; newPic: string;
  };
  result: ImpactSummaryEvent;
  nodes: GraphNode[];
  edges: GraphEdge[];
  unresolved: UnresolvedCall[];
  truncated: boolean;
  role: Role;
  at: Date;
  database?: string | null;
}

const DIRECTION: Record<string, string> = {
  up: "upstream (what it depends on)", down: "downstream (what it affects)", both: "both directions",
};
const CHANGE: Record<string, string> = {
  length: "a length change", type: "a type change", rename: "a rename", delete: "removing it",
};
const READING = "How to read this: *certain* links were read directly from the code; *inferred* links were deduced (for example from a shared table) and should be checked; *unresolved* calls go somewhere the analysis couldn't work out.";

export const isField = (r: ImpactSummaryEvent): r is FieldImpactResult => r.mode === "field" && "checklist" in r;

const typeName = (label: NodeLabel, role: Role) => namesFor(label, role).primary;
const named = (n: Pick<GraphNode, "label" | "name">, role: Role) => code(displayName(n.label, n.name, role));

/** "CUST-ACCT-NO (Data item, PIC 9(10)) → a length change to 9(12)" */
function subjectLine(p: ImpactReportInput["params"], r: ImpactSummaryEvent, role: Role): string {
  const kind = typeName(p.startLabel, role).toLowerCase();
  if (!isField(r)) return `What ${named({ label: p.startLabel, name: p.startName }, role)} (${kind}) touches, ${DIRECTION[p.direction] ?? p.direction}, up to ${plural(p.depth, "hop")} away.`;
  const pic = r.pic ? ` (${r.pic})` : "";
  const to = r.newPic && (r.changeType === "length" || r.changeType === "type") ? ` to ${code(r.newPic)}` : "";
  return `What breaks if the ${kind} ${named({ label: p.startLabel, name: p.startName }, role)}${pic} gets ${CHANGE[r.changeType] ?? r.changeType}${to}.`;
}

function about(i: ImpactReportInput): string {
  const p = i.params;
  return [
    `- **Generated:** ${stamp(i.at)} by LegacyLens from the live Neo4j graph${i.database ? ` (database ${code(i.database)})` : ""}`,
    `- **Settings:** ${isField(i.result) ? `${CHANGE[p.changeType] ?? p.changeType}` : DIRECTION[p.direction] ?? p.direction}, up to ${plural(Math.min(p.depth, isField(i.result) ? 3 : 5), "hop")}, inferred links ${p.includeInferred ? "included" : "left out"}`,
    `- **Wording:** ${i.role === "developer" ? "technical terms first" : "plain names first, technical terms in brackets"}`,
  ].join("\n");
}

function countsTable(nodes: GraphNode[], startId: string, role: Role): string {
  const by = new Map<NodeLabel, number>();
  for (const n of nodes) if (n.id !== startId && n.label !== "System") by.set(n.label, (by.get(n.label) ?? 0) + 1);
  const rows = LABEL_ORDER.filter((l) => by.get(l)).map((l) => {
    const names = namesFor(l, role);
    return [esc(names.primary + (names.secondary ? ` (${names.secondary})` : "")), String(by.get(l))];
  });
  return table(["Reached", "Count"], rows, ["l", "r"]);
}

function fieldCounts(r: FieldImpactResult): string {
  const c = r.counts;
  return table(["What", "Count"], [
    ["Programs that use the data item (must change)", String(c.programsUsing)],
    ["Programs that only include its copybook (must test)", String(c.programsIncludeOnly)],
    ["Database tables", String(c.tables)], ["Table columns", String(c.columns)],
    ["Business rules", String(c.rules)], ["Scheduled jobs", String(c.jobs)],
    ["Screen actions (CICS)", String(c.transactions)], ["Calls we couldn't resolve", String(c.unresolved)],
  ], ["l", "r"]);
}

function honestyLine(edges: GraphEdge[]): string {
  const h = honesty(edges);
  if (!h.total) return "**Confidence:** no links in this result.";
  return `**Confidence:** ${h.pct}% of the ${h.total} links in this result are certain (${h.certain} certain, ${h.inferred} inferred, ${h.unresolved} unresolved).`;
}

function riskSection(r: ImpactSummaryEvent, p: ImpactReportInput["params"], role: Role): string | null {
  if (!r.risk) return null;
  const rows = r.risk.factors.map((f) => [esc(f.label), String(f.value), String(Math.round(f.contribution))]);
  return blocks(
    heading(2, `Risk of ${displayName(p.startLabel, p.startName, role)}: ${r.risk.score} (${r.risk.band})`),
    "Change risk is 0–100. Each factor adds its share:",
    table(["Factor", "Value", "Points"], rows, ["l", "r", "r"]),
  ).trimEnd();
}

function checkItem(c: ChecklistItem): string {
  const bits = [
    c.riskScore !== null ? `risk ${c.riskScore}` : null,
    c.mode ? (c.mode === "write" ? "writes it" : "reads it") : null,
    c.confidence === "inferred" ? "inferred: check it" : null,
  ].filter(Boolean).join(" · ");
  const steps = c.paragraphs.length ? ` Steps: ${c.paragraphs.map(code).join(", ")}.` : "";
  const ev = c.evidence.length ? ` Evidence: ${c.evidence.slice(0, 3).map(code).join(", ")}${c.evidence.length > 3 ? ` +${c.evidence.length - 3} more` : ""}.` : "";
  return `- [ ] ${code(c.name)}${bits ? ` (${bits})` : ""}: ${esc(c.reason).replace(/\.$/, "")}.${steps}${ev}`;
}

function checklistSection(r: FieldImpactResult): string | null {
  if (!r.checklist.length) return null;
  const parts = (["must_change", "must_test"] as const).map((tag) => {
    const items = r.checklist.filter((c) => c.tag === tag);
    if (!items.length) return null;
    return blocks(heading(3, `${TAG_TEXT[tag].label} (${items.length})`), `${TAG_TEXT[tag].hint}.`, items.map(checkItem).join("\n")).trimEnd();
  });
  return blocks(heading(2, "Change checklist"), ...parts).trimEnd();
}

function tierSection(tier: ApprovalTier | undefined): string | null {
  if (!tier) return null;
  const sensitive = tier.sensitive.length
    ? `**Sensitive data reached:** ${tier.sensitive.map(code).join(", ")}`
    : null;
  return blocks(
    heading(2, `Approval tier: ${tierText(tier)} (${tier.name})`),
    tier.reasons.map((r) => `- ${esc(r)}`).join("\n"),
    sensitive,
  ).trimEnd();
}

function actionItemLine(item: ActionItem, role: Role): string {
  const kind = namesFor(item.label as NodeLabel, role)?.primary.toLowerCase() ?? item.label.toLowerCase();
  const bits = [
    kind,
    item.riskScore !== null && item.riskScore !== undefined ? `risk ${item.riskScore}` : null,
    item.confidence === "inferred" ? "inferred: check it" : item.confidence === "unresolved" ? "unresolved" : null,
  ].filter(Boolean).join(" · ");
  const ev = item.evidence.length ? ` Evidence: ${item.evidence.slice(0, 3).map(code).join(", ")}${item.evidence.length > 3 ? ` +${item.evidence.length - 3} more` : ""}.` : "";
  return `- [ ] ${code(item.name)}${bits ? ` (${bits})` : ""}: ${esc(item.reason).replace(/\.$/, "")}.${ev}`;
}

function actionPlanSection(plan: ActionPlan, role: Role): string | null {
  const parts = BUCKETS.map((b) => {
    const items = itemsIn(plan, b);
    if (!items.length) return null;
    const rule = plan.rules[b] ? esc(plan.rules[b]!) : null;
    return blocks(heading(3, `${BUCKET_TEXT[b].label} (${items.length})`), rule, items.map((it) => actionItemLine(it, role)).join("\n")).trimEnd();
  }).filter(Boolean);
  if (!parts.length) return null;
  return blocks(heading(2, "Action plan"), ...parts).trimEnd();
}

function verifiedSection(verified: VerifiedCall[] | undefined): string | null {
  if (!verified?.length) return null;
  const rows = verified.map((v) => [
    code(v.source), code(v.target), code(v.hint), v.evidence ? code(v.evidence) : "",
    esc(v.expert), code(v.verifiedAt), esc(v.reason),
  ]);
  return blocks(
    heading(2, `Verified calls (${verified.length})`),
    "Calls resolved by an expert in the graph:",
    table(["From", "To", "Call", "Evidence", "Verified by", "Verified at", "Reason"], rows),
  ).trimEnd();
}

/** Jobs and screen actions to re-run: the field result's test scope, or the ones reached. */
export function scopeOf(i: Pick<ImpactReportInput, "result" | "nodes">): ScopeItem[] {
  if (isField(i.result)) return i.result.testScope;
  return i.nodes.filter((n) => n.label === "Job" || n.label === "Transaction").map((n) => ({
    id: n.id, name: n.name, label: n.label as "Job" | "Transaction",
    schedule: typeof n.props.schedule === "string" ? n.props.schedule : null, programs: [],
  }));
}

function scopeLines(scope: ScopeItem[], role: Role): string {
  return scope.map((s) => `- [ ] ${code(s.name)} (${typeName(s.label, role).toLowerCase()}, ${esc(s.schedule ?? "online")})${s.programs.length ? `: runs ${s.programs.map(code).join(", ")}` : ""}`).join("\n");
}

function scopeSection(i: ImpactReportInput): string {
  const scope = scopeOf(i);
  return blocks(heading(2, `Test scope (${scope.length})`),
    scope.length ? "Re-run these after the change: each one starts at least one affected program." : "No scheduled job or screen action runs an affected program.",
    scopeLines(scope, i.role)).trimEnd();
}

function rulesSection(nodes: GraphNode[]): string | null {
  const rules = nodes.filter((n) => n.label === "BusinessRule");
  if (!rules.length) return null;
  const text = (n: GraphNode) => [n.props.text, n.props.summary, n.props.description].find((x) => typeof x === "string") as string | undefined;
  return blocks(heading(2, `Business rules affected (${rules.length})`),
    rules.map((n) => `- ${code(n.name)}${text(n) ? `: ${esc(text(n))}` : ""}`).join("\n")).trimEnd();
}

function unresolvedSection(i: ImpactReportInput): string {
  if (!i.unresolved.length) return blocks(heading(2, "What we couldn't resolve"), "Every call in this result was resolved. Nothing is hidden.").trimEnd();
  const byEdge = new Map(i.edges.map((e) => [e.id, e]));
  const byNode = new Map(i.nodes.map((n) => [n.id, n]));
  const rows = i.unresolved.map((u) => {
    const target = byNode.get(byEdge.get(u.edgeId)?.target ?? "");
    const c = target?.props.candidates;
    const maybe = Array.isArray(c) ? c.filter((x): x is string => typeof x === "string") : [];
    return [code(u.from), code(u.hint), esc(u.kind.replace("_", " ")), code(u.evidence), maybe.length ? maybe.map(code).join(", ") : "none found"];
  });
  return blocks(heading(2, `What we couldn't resolve (${i.unresolved.length})`),
    "We couldn't work out where these calls go, so the change may reach more than this report lists. Check each one in the source.",
    table(["From", "Call", "Kind", "Evidence", "Possible targets"], rows)).trimEnd();
}

function reachedSection(i: ImpactReportInput): string {
  const sure = reachConfidence(i.nodes, i.edges);
  const rows = i.nodes.filter((n) => n.id !== i.params.startId && n.label !== "System")
    .sort((a, b) => (a.hop ?? 0) - (b.hop ?? 0) || LABEL_ORDER.indexOf(a.label) - LABEL_ORDER.indexOf(b.label) || a.name.localeCompare(b.name))
    .map((n) => [String(n.hop ?? ""), named(n, i.role), esc(typeName(n.label, i.role)), whereItLives(n) ? code(whereItLives(n)) : "",
      esc(n.direction ?? ""), esc(sure[n.id] ?? ""), typeof n.props.riskScore === "number" ? String(n.props.riskScore) : ""]);
  return blocks(heading(2, `Everything reached (${rows.length})`),
    i.truncated ? "> Only the nearest items are listed: more were found. Run it with fewer hops or one direction to see the rest." : null,
    table(["Hop", "Name", "Type", "Where", "Direction", "How sure", "Risk"], rows, ["r", "l", "l", "l", "l", "l", "r"])).trimEnd();
}

function evidenceSection(nodes: GraphNode[], edges: GraphEdge[]): string {
  const name = new Map(nodes.map((n) => [n.id, n.name]));
  const rows = [...edges].sort((a, b) => a.type.localeCompare(b.type) || a.source.localeCompare(b.source))
    .map((e) => [code(name.get(e.source) ?? e.source), esc(REL_TEXT[e.type]?.out ?? e.type.toLowerCase()), code(name.get(e.target) ?? e.target), esc(e.confidence), e.evidence ? code(e.evidence) : ""]);
  return blocks(heading(2, `Evidence: every link (${rows.length})`), table(["From", "Link", "To", "Confidence", "Where in the source"], rows)).trimEnd();
}

const nextSection = (qs: string[]) => qs.length ? blocks(heading(2, "Questions to ask next"), qs.map((q) => `- ${esc(q)}`).join("\n")).trimEnd() : null;

/** The full impact report: summary, checklist, test scope, rules, unresolved, items, evidence. */
export function impactReport(i: ImpactReportInput): string {
  const r = i.result;
  const title = isField(r) ? `Impact report: ${i.params.startName}` : `Impact report: ${displayName(i.params.startLabel, i.params.startName, i.role)}`;
  return blocks(
    heading(1, title),
    subjectLine(i.params, r, i.role),
    about(i),
    heading(2, "Summary"),
    esc(r.summary.text),
    isField(r) ? fieldCounts(r) : countsTable(i.nodes, i.params.startId, i.role),
    honestyLine(i.edges),
    i.truncated && "> Only the nearest items are included: more were found.",
    tierSection(r.actions?.tier),
    riskSection(r, i.params, i.role),
    r.actions ? actionPlanSection(r.actions, i.role) : (isField(r) && checklistSection(r)),
    scopeSection(i),
    rulesSection(i.nodes),
    verifiedSection(r.verified),
    unresolvedSection(i),
    reachedSection(i),
    evidenceSection(i.nodes, i.edges),
    nextSection(r.followUps ?? []),
    `---\n${READING}`,
  );
}

/** The short hand-over for testers: what to re-run, what to recompile, what to check by hand. */
export function testScopeReport(i: ImpactReportInput): string {
  const r = i.result;
  const scope = scopeOf(i);
  const programs = isField(r) ? null : i.nodes.filter((n) => n.label === "Program" && n.id !== i.params.startId);
  const progLines = r.actions
    ? (["must_change", "must_test", "safe"] as const).map((b) => {
      const items = itemsIn(r.actions!, b);
      return items.length
        ? blocks(heading(3, `${BUCKET_TEXT[b].label} (${items.length})`), items.map((c) => `- [ ] ${code(c.name)}${c.riskScore !== null && c.riskScore !== undefined ? ` (risk ${c.riskScore})` : ""}`).join("\n")).trimEnd()
        : null;
    })
    : isField(r)
      ? (["must_change", "must_test"] as const).map((tag) => {
        const items = r.checklist.filter((c) => c.tag === tag);
        return items.length ? blocks(heading(3, `${TAG_TEXT[tag].label} (${items.length})`), items.map((c) => `- [ ] ${code(c.name)}${c.riskScore !== null ? ` (risk ${c.riskScore})` : ""}`).join("\n")).trimEnd() : null;
      })
      : [programs?.length ? programs.map((n) => `- [ ] ${code(n.name)}${typeof n.props.riskScore === "number" ? ` (risk ${n.props.riskScore})` : ""}`).join("\n") : "No other program was reached."];
  return blocks(
    heading(1, `Test scope: ${i.params.startName}`),
    subjectLine(i.params, r, i.role),
    about(i),
    tierSection(r.actions?.tier),
    heading(2, `Re-run (${scope.length})`),
    scope.length ? scopeLines(scope, i.role) : "No scheduled job or screen action runs an affected program.",
    heading(2, "Recompile and retest"),
    ...progLines,
    verifiedSection(r.verified),
    heading(2, "Check by hand"),
    i.unresolved.length
      ? i.unresolved.map((u) => `- [ ] ${code(u.from)} calls ${code(u.hint)} (${code(u.evidence)}): the target couldn't be worked out`).join("\n")
      : "Nothing: every call was resolved.",
    honestyLine(i.edges),
    `---\n${READING}`,
  );
}
