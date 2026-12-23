// fetch wrapper: timeout, JSON, and errors a person can act on (never a stack trace or raw code).

import { outageOf, useNet } from "../store/net";

export class ApiError extends Error {
  constructor(
    public readonly status: number, // 0 = network / timeout
    public readonly friendly: string,
    public readonly detail: string,
  ) {
    super(friendly);
    this.name = "ApiError";
  }
}

/** Pure (unit-tested): the sentence the UI shows for a failed call. */
export function friendlyMessage(status: number, detail = "", path = ""): string {
  if (status === 0 && detail === "timeout")
    return "That took too long, so we stopped waiting. Try again, or pick something smaller.";
  if (status === 0)
    return "We can't reach the LegacyLens server. Is Docker running? (./tasks.ps1 up)";
  if (path.startsWith("/verify") && status >= 400 && status < 500) {
    // The verify endpoint's own messages are written for people (D-078); field errors are not.
    if (status === 422 && (!detail || detail.startsWith("[")))
      return "Check the form: a program name, your name (2+ characters) and a reason (10+ characters, one line).";
    if (detail) return detail;
  }
  if (status === 401)
    return "Neo4j refused the connection. Check the address, user name and password.";
  if (status === 403 && path.startsWith("/connect"))
    return "This online copy only uses its own demo database. To connect to yours, run LegacyLens locally.";
  if (status === 429) {
    const wait = /(\d+) s/.exec(detail)?.[1];
    return `That's a lot of questions in a minute. Try again in ${wait ? `${wait} seconds` : "a moment"}.`;
  }
  if (status === 404) return "That item isn't in the graph any more. It may have been reloaded.";
  if (status === 422)
    return path.startsWith("/connect")
      ? "That address doesn't look right. It should start with bolt:// or neo4j://"
      : "We couldn't understand that request. Try different wording.";
  if (status === 503)
    return "The server is running but isn't connected to Neo4j. Reconnect, or check that the Neo4j container is healthy.";
  if (status === 504) return "Neo4j took too long to answer, so the query was stopped. Try a smaller view.";
  return "Something went wrong on the server. Try again in a moment.";
}

export interface RequestOptions {
  method?: "GET" | "POST";
  body?: unknown;
  params?: Record<string, string | number | boolean | undefined>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined) query.set(k, String(v));
  const url = `/api${path}${query.size ? `?${query}` : ""}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort("timeout"), opts.timeoutMs ?? 15_000);
  opts.signal?.addEventListener("abort", () => ctrl.abort("cancelled"));
  let res: Response;
  try {
    res = await fetch(url, {
      method: opts.method ?? "GET",
      headers: opts.body ? { "Content-Type": "application/json" } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
  } catch {
    const reason = ctrl.signal.reason === "timeout" ? "timeout" : ctrl.signal.reason === "cancelled" ? "cancelled" : "network";
    const outage = outageOf(0, reason);
    if (outage) useNet.getState().failed(outage);
    throw new ApiError(0, friendlyMessage(0, reason), reason);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    const outage = outageOf(res.status, "");
    if (outage) useNet.getState().failed(outage);
    let detail = "";
    try {
      const body = (await res.json()) as { detail?: unknown };
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail ?? "");
    } catch { /* not JSON */ }
    throw new ApiError(res.status, friendlyMessage(res.status, detail, path), detail);
  }
  const ms = Number(res.headers.get("X-Query-Time-Ms"));
  useNet.getState().ok(path, Number.isFinite(ms) && res.headers.has("X-Query-Time-Ms") ? ms : null);
  return (await res.json()) as T;
}

export function errorText(err: unknown): string {
  return err instanceof ApiError ? err.friendly : "Something unexpected went wrong. Try again.";
}
