// Pure helpers and state store for Analyze PR (Item 5).

import { create } from "zustand";

import type { ActionBucket, AnalyzePrResult, PrFieldImpact } from "../../api/types";
import { BUCKETS, bucketCounts } from "../impact/actions";

export interface PrDialogState {
  open: boolean;
  prUrl: string;
  diff: string;
  sampleTitle: string | null;
  result: AnalyzePrResult | null;
  error: string | null;
  copied: boolean;
  setOpen: (v: boolean) => void;
  setPrUrl: (v: string) => void;
  setDiff: (v: string) => void;
  loadSampleText: (diff: string, title: string) => void;
  setResult: (r: AnalyzePrResult | null) => void;
  setError: (e: string | null) => void;
  setCopied: (v: boolean) => void;
  reset: () => void;
}

const INITIAL = {
  prUrl: "",
  diff: "",
  sampleTitle: null as string | null,
  result: null as AnalyzePrResult | null,
  error: null as string | null,
  copied: false,
};

export const usePrDialog = create<PrDialogState>()((set) => ({
  open: false,
  ...INITIAL,
  setOpen: (open) => set({ open, ...INITIAL }),
  setPrUrl: (prUrl) => set({ prUrl, result: null, error: null, copied: false }),
  setDiff: (diff) => set({ diff, sampleTitle: null, result: null, error: null, copied: false }),
  loadSampleText: (diff, sampleTitle) => set({
    prUrl: "", diff, sampleTitle, result: null, error: null, copied: false,
  }),
  setResult: (result) => set({ result, copied: false }),
  setError: (error) => set({ error }),
  setCopied: (copied) => set({ copied }),
  reset: () => set({ ...INITIAL }),
}));

/** Aggregate traffic-light counts across all matched fields in a PR analysis. */
export function aggregatePrBuckets(impacts: PrFieldImpact[]): Record<ActionBucket, number> {
  const totals: Record<ActionBucket, number> = {
    must_change: 0, must_test: 0, safe: 0, manual_audit: 0,
  };
  for (const imp of impacts) {
    if (!imp.actions) continue;
    const c = bucketCounts(imp.actions);
    for (const b of BUCKETS) totals[b] += c[b];
  }
  return totals;
}
