export interface Health {
  status: "ok";
  neo4j: "reachable" | "unreachable";
  neo4jError: string | null;
  llm: string;
  /** Provider and model only (Phase 6); the key never leaves the server. */
  llmEnabled: boolean;
  llmProvider: string | null;
  llmModel: string | null;
  /** Phase 9: the startup warm-up has planned every query shape (the first clicks are fast). */
  warm: boolean;
  /** D-078: a hosted copy refuses writes, so "Verify as expert" is hidden there. */
  readOnly?: boolean;
  /** Active dataset key ("synthetic" | "carddemo") and human-readable label. */
  dataset?: string | null;
  datasetLabel?: string | null;
}

export async function fetchHealth(): Promise<Health> {
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error(`Health check failed (${res.status})`);
  return (await res.json()) as Health;
}

/** Pure helper (unit-tested): a one-line status for the UI. */
export function describeHealth(h: Health | undefined, error: unknown): string {
  if (error) return "LegacyLens server unreachable: is Docker running?";
  if (!h) return "Checking the server…";
  if (h.neo4j !== "reachable") return "Server ok · Neo4j unreachable";
  return h.warm ? "Server ok · Neo4j reachable" : "Server ok · Neo4j reachable · warming up (a few seconds)";
}
