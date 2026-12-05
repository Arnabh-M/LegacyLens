// Impact streaming over Server-Sent Events (GET /api/impact/stream).
// The server sends `hop` (one per distance), `unresolved`, `summary`, then `done`, or `error`.
// Closing the EventSource is the Cancel button: the server notices and stops the query.

import type { ChangeType, ImpactDirection, ImpactHop, ImpactSummaryEvent, UnresolvedEvent } from "./types";

export interface StreamParams {
  nodeId: string;
  direction: ImpactDirection;
  maxDepth: number;
  includeInferred: boolean;
  limit?: number;
  mode?: "auto" | "generic" | "field";
  changeType?: ChangeType;
  newPic?: string;
}

export interface StreamHandlers {
  hop: (e: ImpactHop) => void;
  unresolved: (e: UnresolvedEvent) => void;
  summary: (e: ImpactSummaryEvent) => void;
  done: () => void;
  error: (message: string) => void;
}

/** Pure (unit-tested): the stream URL for a set of parameters. */
export function streamUrl(p: StreamParams): string {
  const q = new URLSearchParams({
    nodeId: p.nodeId, direction: p.direction, maxDepth: String(p.maxDepth),
    includeInferred: String(p.includeInferred), mode: p.mode ?? "auto",
  });
  if (p.limit) q.set("limit", String(p.limit));
  if (p.changeType) q.set("changeType", p.changeType);
  if (p.newPic?.trim()) q.set("newPic", p.newPic.trim());
  return `/api/impact/stream?${q}`;
}

/** Open the stream. Returns `cancel`, which closes it (and stops the server-side query). */
export function openImpactStream(p: StreamParams, on: StreamHandlers): () => void {
  const es = new EventSource(streamUrl(p));
  let finished = false;
  const finish = () => { finished = true; es.close(); };
  const parse = <T,>(e: Event) => JSON.parse((e as MessageEvent<string>).data) as T;

  es.addEventListener("hop", (e) => on.hop(parse<ImpactHop>(e)));
  es.addEventListener("unresolved", (e) => on.unresolved(parse<UnresolvedEvent>(e)));
  es.addEventListener("summary", (e) => on.summary(parse<ImpactSummaryEvent>(e)));
  es.addEventListener("done", () => { finish(); on.done(); });
  // A named `error` event comes from the server (with a detail); a plain one is the network.
  es.addEventListener("error", (e) => {
    if (finished) return;
    const data = (e as MessageEvent<string>).data;
    let detail = "We lost the connection to the server while tracing the impact. Try again.";
    if (data) try { detail = (JSON.parse(data) as { detail: string }).detail; } catch { /* keep */ }
    finish();
    on.error(detail);
  });
  return finish;
}
