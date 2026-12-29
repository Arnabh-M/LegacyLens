import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";

import { request } from "../../api/client";
import { useSession } from "../../store/session";
import type { DfCalls, DfDirection, DfFindings, DfSummary, DfSymbols, DfTrace } from "./types";

// Read-only data-flow endpoints (backend/app/api/data_flow.py). Every query is keyed by the
// connected database, so switching datasets never shows another dataset's results.

export const dfApi = {
  summary: () => request<DfSummary>("/data-flow/summary"),
  symbols: (p: { q?: string; program?: string; fieldUid?: string; limit?: number; offset?: number }, signal?: AbortSignal) =>
    request<DfSymbols>("/data-flow/symbols", { params: { limit: 20, ...p }, signal }),
  trace: (id: string, direction: DfDirection, depth: number, limit = 30) =>
    request<DfTrace>("/data-flow/trace", { params: { id, direction, depth, limit }, timeoutMs: 20_000 }),
  calls: (program: string) => request<DfCalls>("/data-flow/calls", { params: { program, limit: 50 } }),
  findings: (id: string) => request<DfFindings>("/data-flow/findings", { params: { id, limit: 50 } }),
};

function useDbKey(): string {
  return useSession((s) => s.connection?.database ?? "none");
}

/** Availability is fetched once per database (no retry loop when it is unavailable). */
export function useDfSummary() {
  const db = useDbKey();
  return useQuery({ queryKey: ["df", db, "summary"], queryFn: dfApi.summary, staleTime: 5 * 60_000, retry: false });
}

export function useDfAvailable(): boolean {
  return useDfSummary().data?.available === true;
}

export function useDfSymbols(q: string, program: string, enabled: boolean) {
  const db = useDbKey();
  return useQuery({
    queryKey: ["df", db, "symbols", q, program],
    queryFn: ({ signal }) => dfApi.symbols({ q: q || undefined, program: program || undefined }, signal),
    enabled: enabled && (q.length >= 2 || program.length >= 2),
    staleTime: 60_000,
    retry: false,
  });
}

export function useDfProgramSymbols(program: string | null, offset: number, enabled: boolean) {
  const db = useDbKey();
  return useQuery({
    queryKey: ["df", db, "program-symbols", program, offset],
    queryFn: ({ signal }) => dfApi.symbols({ program: program!, limit: 100, offset }, signal),
    enabled: enabled && Boolean(program),
    staleTime: 60_000,
    retry: false,
  });
}

export function useDfTrace(id: string | null, direction: DfDirection, depth: number, enabled: boolean) {
  const db = useDbKey();
  return useQuery({
    queryKey: ["df", db, "trace", id, direction, depth],
    queryFn: () => dfApi.trace(id!, direction, depth),
    enabled: enabled && Boolean(id),
    staleTime: 60_000,
    retry: false,
  });
}

export function useDfCalls(program: string, enabled: boolean) {
  const db = useDbKey();
  return useQuery({
    queryKey: ["df", db, "calls", program],
    queryFn: () => dfApi.calls(program),
    enabled: enabled && program.length >= 2,
    staleTime: 0, // the backend reconciles expert decisions on every request
    retry: false,
  });
}

/** The value after it has stopped changing for `ms` (search boxes: one request per pause, not per key). */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
