// Expert verification (D-078): resolve one unresolved call, and the audit trail of resolved ones.
// The only place the UI writes to the graph. Shared by the Schematic and classic impact panels.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Loader2, UserCheck } from "lucide-react";
import { useState, type CSSProperties, type FormEvent } from "react";
import { create } from "zustand";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import { fetchHealth } from "../../api/health";
import type { UnresolvedCall, VerifiedCall, VerifyResult } from "../../api/types";
import { useImpact } from "../../store/impact";
import { useSession } from "../../store/session";
import { canSubmit, normaliseProgram, whenText } from "./verify";

/** The last verification made in this tab, so the panel can say what just changed. */
export const useLastVerify = create<{ last: VerifyResult | null; set: (v: VerifyResult | null) => void }>()(
  (set) => ({ last: null, set: (last) => set({ last }) }));

const NAME_KEY = "ll.expertName";

function savedName(): string {
  try { return localStorage.getItem(NAME_KEY) ?? ""; } catch { return ""; }
}

/** Hidden on a hosted copy: the server refuses writes there. */
function useReadOnly(): boolean {
  const h = useQuery({ queryKey: ["health"], queryFn: fetchHealth, retry: false, staleTime: Infinity });
  return h.data?.readOnly === true;
}

/** "Verify as expert" for one unresolved call: a button that opens a short form. */
export function VerifyCall({ call, unknownId, candidates }: { call: UnresolvedCall; unknownId: string; candidates: string[] }) {
  const readOnly = useReadOnly();
  const database = useSession((s) => s.connection?.database) ?? "the connected database";
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(candidates[0] ?? "");
  const [expert, setExpert] = useState(savedName);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (readOnly || !unknownId) return null;

  const form = { target: normaliseProgram(target), expert: expert.trim(), reason: reason.trim() };
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit(form) || busy) return;
    setBusy(true);
    setError(null);
    try {
      const v = await api.verify({ unknownId, ...form });
      try { localStorage.setItem(NAME_KEY, form.expert); } catch { /* private mode */ }
      useLastVerify.getState().set(v);
      setOpen(false);
      await qc.invalidateQueries(); // overview, search, cards: the graph changed
      useImpact.getState().update({}); // re-run this impact: counts, map, plan and tier update
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} data-testid="verify-open"
        className="inline-flex items-center gap-1.5 self-start rounded border border-line bg-surface px-2 py-0.5 text-[12px] font-semibold hover:bg-raised">
        <UserCheck className="h-3.5 w-3.5" aria-hidden /> Verify as expert
      </button>
    );

  const field = "w-full rounded border border-line bg-surface px-2 py-1 text-[12px] text-ink";
  return (
    <form onSubmit={submit} aria-label={`Verify ${call.from} ${call.hint}`} data-testid="verify-form"
      className="grid gap-2 rounded border border-line-strong bg-surface p-2.5 text-[12px]">
      <p className="font-semibold">Where does <span className="font-mono">{call.from} · {call.hint}</span> really go?</p>
      <label className="grid gap-1">
        <span className="text-muted">It calls the program</span>
        {candidates.length > 0 && (
          <span className="flex flex-wrap gap-1" role="group" aria-label="Possible targets found in the code">
            {candidates.map((c) => (
              <button key={c} type="button" aria-pressed={form.target === c} onClick={() => setTarget(c)}
                className={`rounded-full border px-2 py-0.5 font-mono ${form.target === c ? "border-ink bg-raised font-semibold" : "border-line"}`}>{c}</button>
            ))}
          </span>
        )}
        <input className={`${field} font-mono uppercase`} value={target} onChange={(e) => setTarget(e.target.value)} maxLength={40}
          placeholder={candidates.length ? "or type another program name" : "program name, e.g. ACCTVAL"} aria-label="Program it really calls" />
      </label>
      <label className="grid gap-1">
        <span className="text-muted">Your name</span>
        <input className={field} value={expert} onChange={(e) => setExpert(e.target.value)} maxLength={60} autoComplete="name" />
      </label>
      <label className="grid gap-1">
        <span className="text-muted">Why: what you saw in the source (10+ characters)</span>
        <input className={field} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400}
          placeholder={`e.g. ${call.hint.replace(/^CALL\s+/, "")} is always set to ${candidates[0] ?? "ACCTVAL"} before line ${call.evidence.split(":")[1] ?? "?"}`} />
      </label>
      <p className="text-[11px] text-muted">
        This writes to <b className="text-ink">{database}</b>: the call becomes a certain link, with your name, the time and your reason on it. Risk scores are recalculated.
      </p>
      {error && <p className="text-[12px] text-danger" role="alert">{error}</p>}
      <span className="flex gap-2">
        <button type="submit" disabled={!canSubmit(form) || busy}
          className="inline-flex items-center gap-1.5 rounded bg-ink px-2.5 py-1 font-semibold text-surface disabled:opacity-40">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <BadgeCheck className="h-3.5 w-3.5" aria-hidden />}
          {busy ? "Saving…" : "Verify"}
        </button>
        <button type="button" onClick={() => { setOpen(false); setError(null); }} className="rounded border border-line px-2.5 py-1 hover:bg-raised">Cancel</button>
      </span>
    </form>
  );
}

/** The audit trail: calls an expert resolved, made by programs in this result. */
export function VerifiedCalls({ calls }: { calls: VerifiedCall[] }) {
  const last = useLastVerify((s) => s.last);
  if (!calls.length) return null;
  return (
    <section aria-label="Calls verified by an expert" className="grid gap-1.5" data-testid="verified-calls">
      <p className="flex items-center gap-1.5 text-[12px] font-semibold">
        <BadgeCheck className="ll-tone h-4 w-4" style={{ "--tone": "var(--sx-safe-text, var(--ll-ok))" } as CSSProperties} aria-hidden />
        Verified by an expert ({calls.length})
      </p>
      {calls.map((c) => {
        const fresh = last && last.source === c.source && last.target === c.target && last.verifiedAt === c.verifiedAt;
        return (
          <div key={`${c.source}>${c.target}@${c.verifiedAt}`} className={`border-l-4 py-1 pl-2.5 text-[12px] ${fresh ? "bg-raised" : ""}`}
            style={{ borderColor: "var(--sx-safe-text, var(--ll-ok))" }}>
            <span className="block font-mono font-semibold">{c.source} → {c.target}</span>
            <span className="block text-[11px] text-muted">was <span className="font-mono">{c.hint}</span> · {c.evidence}</span>
            <span className="block text-[11px]">Verified by <b>{c.expert}</b>, {whenText(c.verifiedAt)}{fresh ? " (just now)" : ""}: “{c.reason}”</span>
          </div>
        );
      })}
    </section>
  );
}
