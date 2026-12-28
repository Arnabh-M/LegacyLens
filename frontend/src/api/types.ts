// API contract. Mirrors backend/app/models/graph.py: change both in the same commit.

export type Confidence = "certain" | "inferred" | "unresolved";
export type NodeLabel =
  | "System" | "Domain" | "Module" | "Program" | "Paragraph" | "Copybook" | "Field"
  | "Table" | "Column" | "BusinessRule" | "Job" | "Transaction" | "Unknown";

export interface GraphNode {
  id: string; // uid, e.g. "Program:ACCTUPD" (stable across reseeds)
  label: NodeLabel;
  name: string;
  props: Record<string, unknown>;
  hop?: number | null;
  direction?: "upstream" | "downstream" | null;
  parent?: string | null;
}

export interface GraphEdge {
  id: string;
  type: string;
  source: string;
  target: string;
  confidence: Confidence;
  evidence: string;
  props: Record<string, unknown>;
}

export interface UnresolvedCall {
  edgeId: string;
  from: string;
  hint: string;
  kind: string;
  evidence: string;
}

export interface GraphPayload {
  nodes: GraphNode[];
  edges: GraphEdge[];
  truncated: boolean;
  totalAvailable: number;
  unresolved: UnresolvedCall[];
}

export interface ConnectRequest {
  demo?: boolean;
  uri?: string;
  user?: string;
  password?: string;
  database?: string;
}

/** POST /api/edges: relationships among the ids on screen (+ the "?" nodes of unresolved calls). */
export interface EdgesRequest { ids: string[]; includeUnknown?: boolean }

export interface CountItem { name: string; count: number }

export interface SchemaSummary {
  labels: CountItem[];
  relationshipTypes: CountItem[];
  nodeCount: number;
  relationshipCount: number;
  gdsAvailable: boolean;
  communityMethod: string | null;
  dataset?: string | null;
  datasetLabel?: string | null;
}

export interface ConnectResponse { connected: boolean; database: string; schema: SchemaSummary }

export interface SearchHit { id: string; label: NodeLabel; name: string; context: string; score: number }

export interface RiskFactor { key: string; label: string; value: number; weight: number; contribution: number }
export interface RiskBreakdown { score: number; band: "low" | "medium" | "high"; factors: RiskFactor[] }

export interface KnowledgeCard {
  purpose: string | null;
  inputs: string[];
  outputs: string[];
  rules: string[];
  jobs: string[];
  owners: Record<string, string>;
  risk: RiskBreakdown | null;
}

export interface RelationCount { type: string; direction: "in" | "out"; count: number }

export interface NodeDetail {
  node: GraphNode;
  card: KnowledgeCard | null;
  relationCounts: RelationCount[];
  source: string | null;
  sourceFile?: string | null;
  snippetStartLine?: number | null;
  startLine?: number | null;
  endLine?: number | null;
  sourceUrl?: string | null;
  queryMs: number | null;
}

// ---- Impact analysis (Phase 4). Mirrors backend/app/models/impact.py.

export type ImpactDirection = "up" | "down" | "both";
export type ChangeType = "length" | "type" | "rename" | "delete";
export type ChangeTag = "must_change" | "must_test" | "safe";

export interface ImpactRequest {
  nodeId: string;
  direction?: ImpactDirection;
  maxDepth?: number; // 1..5
  relTypes?: string[];
  includeInferred?: boolean;
  limit?: number; // 10..300, nearest nodes first
}

export interface FieldImpactRequest {
  fieldName?: string;
  nodeId?: string;
  changeType?: ChangeType;
  newPic?: string;
  includeInferred?: boolean;
  maxDepth?: number;
}

export interface ImpactSummary {
  byLabel: Record<string, number>;
  upstream: number;
  downstream: number;
  maxHop: number;
  certainEdges: number;
  inferredEdges: number;
  unresolvedEdges: number;
  certainShare: number; // 0..1, the confidence honesty meter
  text: string;
}

export type ActionBucket = "must_change" | "must_test" | "safe" | "manual_audit";

export interface ActionItem {
  id: string; // the node to select (the `?` node for an unresolved call)
  name: string;
  label: string;
  reason: string;
  evidence: string[];
  confidence: "certain" | "inferred" | "unresolved";
  riskScore: number | null;
}

/** Who signs the change off (D-077): 1 routine, 2 review, 3 controlled. */
export interface ApprovalTier {
  level: 1 | 2 | 3;
  name: string;
  approver: string;
  reasons: string[]; // the ones that set the level come first
  sensitive: string[]; // sensitive fields and columns the change reaches
}

/** The traffic-light action list (D-076): red, amber, green, manual audit. */
export interface ActionPlan {
  basis: "generic" | "field";
  mustChange: ActionItem[];
  mustTest: ActionItem[];
  safe: ActionItem[];
  manualAudit: ActionItem[];
  rules: Partial<Record<ActionBucket, string>>;
  certainLinks: number;
  totalLinks: number;
  confidencePct: number; // rounded down: a guess never shows as 100%
  tier?: ApprovalTier; // optional so older fixtures still type-check
}

export interface ImpactResult extends GraphPayload {
  start: GraphNode;
  mode: "generic" | "field";
  summary: ImpactSummary;
  risk: RiskBreakdown | null;
  /** Phase 8: next questions, each a vetted template that runs at once (D-065). */
  followUps: string[];
  /** Always sent by the API; optional here so older fixtures and cached results still type-check. */
  actions?: ActionPlan;
  verified?: VerifiedCall[]; // D-078: calls an expert resolved (optional for older fixtures)
}

export interface ChecklistItem {
  id: string;
  name: string;
  tag: ChangeTag;
  reason: string;
  usesField: boolean;
  mode: "read" | "write" | null;
  paragraphs: string[];
  evidence: string[];
  confidence: "certain" | "inferred";
  riskScore: number | null;
}

export interface ScopeItem {
  id: string;
  name: string;
  label: "Job" | "Transaction";
  schedule: string | null;
  programs: string[];
}

export interface FieldCounts {
  programsUsing: number;
  programsIncludeOnly: number;
  programsViaTables: number;
  tables: number;
  columns: number;
  rules: number;
  jobs: number;
  transactions: number;
  unresolved: number;
  hiddenInferred: number;
}

export interface FieldImpactResult extends ImpactResult {
  changeType: ChangeType;
  pic: string | null;
  newPic: string | null;
  counts: FieldCounts;
  checklist: ChecklistItem[];
  testScope: ScopeItem[];
}

/** SSE `hop` event. */
export interface ImpactHop { hop: number; of: number; nodes: GraphNode[]; edges: GraphEdge[]; truncated: boolean }

/** SSE `unresolved` event. */
export interface UnresolvedEvent { unresolved: UnresolvedCall[]; verified?: VerifiedCall[]; nodes: GraphNode[]; edges: GraphEdge[] }

// ---- Expert verification (D-078). Mirrors backend/app/models/verify.py.
export interface VerifyRequest {
  unknownId: string; // the `?` node, e.g. Unknown:U001
  target: string; // program name
  expert: string;
  reason: string;
}

/** A call an expert resolved: now a certain link carrying who, when and why. */
export interface VerifiedCall {
  source: string;
  target: string;
  hint: string;
  evidence: string;
  expert: string;
  reason: string;
  verifiedAt: string; // ISO 8601, UTC
}

export interface VerifyResult extends VerifiedCall {
  database: string;
  riskRefreshed: boolean;
}

/** SSE `summary` event: the full result without nodes/edges (the hops already carried them). */
export type ImpactSummaryEvent = ImpactResult | FieldImpactResult;

// ---- Ask (Phase 5). Mirrors backend/app/models/ask.py.

export type Role = "business" | "architect" | "developer";

export interface AskRequest {
  question: string;
  role?: Role;
  /** The user picked a different match for a phrase: { "acct_no": "Column:TXN_HIST.acct_no" } */
  choices?: Record<string, string>;
}

export interface EntityOption { id: string; label: NodeLabel; name: string; context: string; score: number }

/** A phrase of the question linked to a node, with the closest alternatives. */
export interface MatchedEntity extends EntityOption { text: string; alternatives: EntityOption[] }

/** A phrase that fits several things equally well: the user must pick one. */
export interface Ambiguity { text: string; options: EntityOption[] }

export type ParamValue = string | number | null;
/** A value of an AI-written query's parameters (validated on the server). */
export type CypherParam = ParamValue | boolean | (string | number | boolean | null)[];

/** One template setting for the Edit form. Entity params are changed through the chips. */
export interface ParamSpec {
  name: string;
  kind: "entity" | "int" | "enum" | "text";
  label: string;
  value: ParamValue;
  options: string[];
  min: number | null;
  max: number | null;
  labels: string[];
}

export interface AskResponse {
  question: string;
  interpretation: string;
  matchedEntities: MatchedEntity[];
  ambiguities: Ambiguity[];
  source: "template" | "llm" | "none";
  intent: string | null;
  title: string | null;
  confidence: number;
  params: Record<string, CypherParam>;
  paramSpec: ParamSpec[];
  cypher: string;
  autoRun: boolean;
  queryToken: string | null;
  runAs: "answer" | "impact";
  suggestions: string[];
  message: string | null;
  /** Phase 6: who chose the query, what the validator checked and rewrote, which model. */
  routedBy: "rules" | "ai";
  checks: string[];
  model: string | null;
}

/** Run a stored interpretation, or a template with edited params. Never Cypher. */
export interface AskRunRequest { queryToken?: string; intent?: string; params?: Record<string, ParamValue> }

export interface AnswerRow { id: string; label: NodeLabel; name: string; hop: number; note: string; riskScore: number | null }

/** A table cell: text, a number, a node reference, or a list of those. */
export type TableCell = string | number | boolean | null | { id: string; label: string; name: string } | { type: string; evidence: string } | TableCell[] | { [k: string]: TableCell };

/** The plain values an AI-written query returned. */
export interface AnswerTable { columns: string[]; rows: TableCell[][] }

export interface AskAnswer extends GraphPayload {
  intent: string;
  title: string;
  anchor: GraphNode | null;
  interpretation: string;
  answerSummary: string;
  rows: AnswerRow[];
  cypher: string;
  params: Record<string, CypherParam>;
  runAs: "answer" | "impact";
  table: AnswerTable | null;
  /** Phase 8: next questions, each a vetted template that runs at once (D-065). */
  followUps: string[];
}

// ---- Explain (Phase 6). Mirrors backend/app/models/explain.py.

export type Wording = "business" | "developer";

export interface ExplainRequest { nodeIds: string[]; role?: Role; wording?: Wording; question?: string }

/** One graph item a sentence is based on. */
export interface EvidenceRef {
  ref: string;
  kind: "node" | "edge";
  id: string;
  label: string;
  name: string;
  /** What to highlight on the map (a relationship: both ends). */
  nodeIds: string[];
  evidence: string;
  confidence: Confidence | null;
}

export interface Sentence { text: string; evidence: EvidenceRef[] }

export interface Explanation {
  summary: Sentence[];
  risks: Sentence[];
  followUps: string[];
  source: "llm" | "rules";
  model: string | null;
  wording: Wording;
  groundedIn: number;
  contextSize: number;
  dropped: number;
  note: string | null;
}

// ---- Lenses (Phase 7). Mirrors backend/app/models/lenses.py.

export type RiskBand = "low" | "medium" | "high";

/** One group of related items on a knowledge card, e.g. "Reads (inputs)": CUST_MASTER, STMT_HDR. */
export interface CardSection { key: string; title: string; items: string[]; total: number }

export interface ComponentCard {
  id: string;
  label: NodeLabel;
  name: string;
  purpose: string;
  where: string | null;
  domain: string | null;
  cluster: number | null;
  riskScore: number | null;
  riskBand: RiskBand | null;
  sections: CardSection[];
}

export interface MatrixRow { id: string; name: string; group: string; cluster: number | null; size: number; riskBand: RiskBand | null }

/** Row `source` depends on column `target`. */
export interface MatrixCell { source: string; target: string; weight: number; certain: number; inferred: number; unresolved: number }

export interface MatrixPayload { level: "module" | "program"; scope: string | null; rows: MatrixRow[]; cells: MatrixCell[] }

export interface MatrixLink {
  kind: "calls" | "data" | "unresolved";
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  via: string | null;
  evidence: string;
  confidence: Confidence;
}

// ---- Crash recovery guide (D-084; mirrors backend/app/models/recovery.py) ----

export type StepStatus = "done" | "failed" | "not_run";
export type DataState = "half_written" | "written" | "not_written";

export interface JobRun { jobId: string; job: string; step: string | null; schedule: string | null }

export interface JobStep { step: string | null; programId: string; program: string; evidence: string | null }

export interface RecoveryStep {
  step: string | null; programId: string; program: string; evidence: string | null;
  confidence: string; status: StepStatus;
}

export interface DataAtRisk {
  tableId: string; table: string; stepProgram: string; writer: string; evidence: string | null;
  paragraph: string | null; confidence: string; sensitive: boolean; state: DataState;
}

export interface WaitingReader {
  programId: string; program: string; tables: string[]; evidence: string[]; confidence: string; jobs: string[];
}

export interface Unconfirmed { program: string; hint: string | null; evidence: string | null; reason: string | null }

export interface RecoveryChecklistItem { text: string; evidence: string[] }

export interface RecoveryGuide {
  jobId: string; job: string; member: string | null; schedule: string | null;
  failedProgram: string; failedStep: string | null; steps: RecoveryStep[]; dataAtRisk: DataAtRisk[];
  waiting: WaitingReader[]; unconfirmed: Unconfirmed[]; checklist: RecoveryChecklistItem[];
  signOff: string | null; truncated: boolean;
}

// ---- Analyze PR (Item 5, dry-run diff impact). Mirrors backend/app/models/pr.py.

export interface AnalyzePrRequest {
  diff?: string | null;
  prUrl?: string | null;
  includeInferred?: boolean;
}

export interface ParsedFieldChange {
  file: string;
  fieldName: string;
  changeType: ChangeType;
  oldPic: string | null;
  newPic: string | null;
  matched: boolean;
  fieldUid: string | null;
}

export interface PrFieldImpact {
  fieldUid: string;
  fieldName: string;
  changeType: ChangeType;
  oldPic: string | null;
  newPic: string | null;
  counts: FieldCounts;
  actions: ActionPlan | null;
  summaryText: string;
}

export interface SamplePrResponse {
  dataset: "carddemo" | "synthetic";
  title: string;
  diff: string;
}

export interface AnalyzePrResult {
  dryRun: boolean;
  source: "diff" | "github_url";
  prUrl: string | null;
  filesChanged: string[];
  parsedChanges: ParsedFieldChange[];
  impacts: PrFieldImpact[];
  tier: ApprovalTier | null;
  markdownComment: string;
  notes: string[];
}

// ---- Junk Finder & Compliance Audit Log (Item 7). Mirrors backend/app/models/audit.py.

export type OrphanKind = "all" | "programs" | "fields" | "copybooks";

export interface OrphanItem {
  id: string;
  name: string;
  label: "Program" | "Field" | "Copybook";
  domain: string | null;
  copybook: string | null;
  file: string | null;
  loc: number | null;
  riskScore: number | null;
  mayBeDynamic: boolean;
  note: string;
}

export interface OrphansResponse {
  kind: OrphanKind;
  counts: { programs: number; fields: number; copybooks: number; total: number };
  items: OrphanItem[];
}

export interface AuditEvent {
  id: string;
  timestamp: string;
  kind: string;
  target: string;
  summary: string;
  tier: string | null;
  status: string;
}

export interface AuditLogResponse {
  verifiedCalls: VerifiedCall[];
  events: AuditEvent[];
  summary: { verifiedCount: number; eventCount: number; hosted: boolean };
}
