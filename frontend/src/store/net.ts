import { create } from "zustand";

/** "server": the LegacyLens API can't be reached. "neo4j": the API is up but Neo4j isn't. */
export type Outage = "server" | "neo4j" | null;

interface NetState {
  outage: Outage;
  /** The last API call's server time (X-Query-Time-Ms), for the dev-mode "query N ms" label. */
  last: { path: string; ms: number } | null;
  ok: (path: string, ms: number | null) => void;
  failed: (outage: Exclude<Outage, null>) => void;
  restored: () => void;
}

export const useNet = create<NetState>()((set, get) => ({
  outage: null,
  last: null,
  ok: (path, ms) => set({ outage: null, ...(ms === null ? {} : { last: { path, ms } }) }),
  failed: (outage) => { if (get().outage !== outage) set({ outage }); },
  restored: () => set({ outage: null }),
}));

/** Pure (unit-tested): which outage, if any, a failed call means. Timeouts and 4xx/5xx
 * answers mean the server is there; only "no answer at all" and 503 are outages. */
export function outageOf(status: number, reason: string): Outage {
  if (status === 0 && reason === "network") return "server";
  if (status === 503) return "neo4j";
  return null;
}
