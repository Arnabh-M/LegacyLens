import { request } from "./client";
import type {
  AskAnswer, AskRequest, AskResponse, AskRunRequest, AnalyzePrRequest, AnalyzePrResult, ComponentCard, ConnectRequest, ConnectResponse,
  ExplainRequest, Explanation, FieldImpactRequest, FieldImpactResult, GraphPayload, ImpactRequest, ImpactResult, JobRun, JobStep, NodeDetail, RecoveryGuide,
  MatrixLink, MatrixPayload, AuditLogResponse, OrphanKind, OrphansResponse, SamplePrResponse, SchemaSummary, SearchHit, VerifyRequest, VerifyResult,
} from "./types";

const enc = encodeURIComponent;

export const api = {
  connect: (body: ConnectRequest) =>
    request<ConnectResponse>("/connect", { method: "POST", body, timeoutMs: 20_000 }),
  schema: () => request<SchemaSummary>("/schema"),
  search: (q: string, limit = 8, signal?: AbortSignal) =>
    request<SearchHit[]>("/search", { params: { q, limit }, signal }),
  overview: () => request<GraphPayload>("/overview", { params: { level: "domain" } }),
  expand: (id: string, limit = 50, offset = 0) =>
    request<GraphPayload>(`/expand/${enc(id)}`, { params: { limit, offset } }),
  neighbors: (id: string, limit = 60) =>
    request<GraphPayload>(`/neighbors/${enc(id)}`, { params: { limit, direction: "both" } }),
  edges: (ids: string[]) =>
    request<GraphPayload>("/edges", { method: "POST", body: { ids, includeUnknown: true } }),
  node: (id: string) => request<NodeDetail>(`/node/${enc(id)}`),
  impact: (body: ImpactRequest) =>
    request<ImpactResult>("/impact", { method: "POST", body, timeoutMs: 20_000 }),
  fieldImpact: (body: FieldImpactRequest) =>
    request<FieldImpactResult>("/field-impact", { method: "POST", body, timeoutMs: 20_000 }),
  ask: (body: AskRequest, signal?: AbortSignal) =>
    request<AskResponse>("/ask", { method: "POST", body, signal, timeoutMs: 60_000 }), // may ask the LLM
  askRun: (body: AskRunRequest, signal?: AbortSignal) =>
    request<AskAnswer>("/ask/run", { method: "POST", body, signal, timeoutMs: 20_000 }),
  explain: (body: ExplainRequest, signal?: AbortSignal) =>
    request<Explanation>("/explain", { method: "POST", body, signal, timeoutMs: 45_000 }),
  cards: (ids: string[], signal?: AbortSignal) =>
    request<ComponentCard[]>("/cards", { method: "POST", body: { ids }, signal }),
  matrix: (module?: string | null) =>
    request<MatrixPayload>("/matrix", { params: module ? { module } : {} }),
  matrixLinks: (source: string, target: string) =>
    request<MatrixLink[]>("/matrix/links", { params: { source, target } }),
  /** The only write (D-078): an expert resolves one unresolved call. */
  verify: (body: VerifyRequest) =>
    request<VerifyResult>("/verify", { method: "POST", body, timeoutMs: 90_000 }), // + risk refresh
  /** Crash recovery guide (D-084, read-only). */
  recoveryJobs: (program: string) => request<JobRun[]>("/recovery/jobs", { params: { program } }),
  recoverySteps: (job: string) => request<JobStep[]>("/recovery/steps", { params: { job } }),
  recovery: (job: string, failed: string, step?: string | null) =>
    request<RecoveryGuide>("/recovery", { params: { job, failed, step: step ?? undefined } }),
  /** Analyze PR (Item 5, dry-run only). */
  prSample: () => request<SamplePrResponse>("/analyze-pr/sample"),
  analyzePr: (body: AnalyzePrRequest) =>
    request<AnalyzePrResult>("/analyze-pr", { method: "POST", body, timeoutMs: 30_000 }),
  /** Junk Finder & Compliance Audit Log (Item 7, read-only). */
  orphans: (kind: OrphanKind = "all") =>
    request<OrphansResponse>("/orphans", { params: { kind } }),
  auditLog: (limit = 100) =>
    request<AuditLogResponse>("/audit-log", { params: { limit } }),
};

/** TanStack Query keys, kept in one place so cache hits line up. */
export const qk = {
  schema: ["schema"] as const,
  node: (id: string) => ["node", id] as const,
  neighbors: (id: string) => ["neighbors", id] as const,
  expand: (id: string, limit: number, offset: number) => ["expand", id, limit, offset] as const,
  overview: ["overview"] as const,
  explain: (ids: string[], wording: string, question = "") => ["explain", ids.join(","), wording, question] as const,
  cards: (ids: string[]) => ["cards", ids.join(",")] as const,
  matrix: (module: string | null) => ["matrix", module ?? ""] as const,
  matrixLinks: (source: string, target: string) => ["matrixLinks", source, target] as const,
};
