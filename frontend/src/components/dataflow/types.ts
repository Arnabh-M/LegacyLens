// Mirror of backend/app/models/data_flow.py (the read-only static data-flow API). Field names match
// the Pydantic models exactly; checked against live /api/data-flow/* responses on CardDemo.

export interface DfEvidence {
  file: string;
  startLine: number;
  endLine: number;
  startColumn: number;
  endColumn: number;
}

/** One COBOL statement: where it is and its (normalized) text. */
export interface DfSite {
  id: string;
  program: string;
  paragraph: string | null;
  operation: string;
  evidence: DfEvidence;
  text: string;
}

/** A scoped variable: one declaration in one program (never identified by name alone). */
export interface DfVariable {
  id: string;
  name: string;
  label: string;
  program: string;
  programUid: string;
  storage: string;
  qualified: string[];
  declaration: DfEvidence;
  pic: string | null;
  fieldUid: string | null;
  mapping: string;
  traceable: boolean;
}

export interface DfAvailability {
  available: boolean;
  /** "ok" | "unavailable" | "ambiguous" | "unsupported" */
  status: string;
  revision: string | null;
  limitations: string[];
}

export interface DfSummary extends DfAvailability {
  counts: Record<string, number | Record<string, number>>;
}

export interface DfSymbols extends DfAvailability {
  items: DfVariable[];
  total: number;
}

/** "supported" | "uncertain" | "partial" (engine.py). */
export type DfEdgeStatus = string;

export interface DfEdge {
  id: string;
  source: string;
  target: string;
  type: string;
  operation: string;
  confidence: string;
  status: DfEdgeStatus;
  site: DfSite;
  sourceDefinitions: string[];
  targetDefinition: string;
  reasons: string[];
}

export interface DfPath {
  direction: "up" | "down";
  status: "direct" | "definition-consistent" | "potential";
  /** Ordered edge ids, as the backend proved them. Never rebuilt on the client. */
  edges: string[];
}

export interface DfFinding {
  source: string;
  target: string;
  sourceName: string;
  targetName: string;
  site: DfSite;
  unit: string;
  sourceCapacity: number;
  targetCapacity: number;
  confidence: string;
  reason: string;
}

export interface DfFindings extends DfAvailability {
  items: DfFinding[];
  total: number;
}

export interface DfCandidate {
  value: string;
  origins: string[];
  internal: boolean;
}

export interface DfCall {
  site: DfSite;
  variable: string;
  symbol: string | null;
  /** "resolved" (inferred only) | "unresolved" | "external" */
  status: string;
  target: string | null;
  confidence: string;
  method: string;
  candidates: DfCandidate[];
  incomplete: boolean;
  reasons: string[];
  definitions: string[];
  assignments: Record<string, DfSite>;
  match: string;
  unknownId: string | null;
  expertTarget: string | null;
  conflict: boolean;
  existingCandidates: string[];
}

export interface DfCalls extends DfAvailability {
  items: DfCall[];
  total: number;
}

export interface DfTrace extends DfAvailability {
  root: DfVariable | null;
  choices: DfVariable[];
  nodes: DfVariable[];
  edges: DfEdge[];
  paths: DfPath[];
  definitions: Record<string, DfSite>;
  boundaries: DfSite[];
  findings: DfFinding[];
  summary: Record<string, number>;
  truncated: boolean;
  analysisMode: string;
}

export type DfDirection = "up" | "down" | "both";
