import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronUp, Link2, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";

import { errorText } from "../../api/client";
import { api, qk } from "../../api/endpoints";
import type { EvidenceRef } from "../../api/types";
import { useExplainPrefs } from "../../store/explain";
import { useSession } from "../../store/session";
import { FollowUps } from "../ask/FollowUps";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Toaster";
import { EvidenceChip } from "./EvidenceChip";
import { defaultWording, sourceLine } from "./evidence";

/**
 * A 3-second scannable brief: crisp headline, spaced key points, subtle amber watch-out banner,
 * and a collapsible "Grounded in N graph links" drawer for zero-repetition inspection on demand.
 */
export function ExplanationPanel({ ids, question, bring, title = "Explain in plain English" }: {
  ids: string[]; question?: string; bring?: (ids: string[]) => Promise<void>; title?: string;
}) {
  const role = useSession((s) => s.role);
  const auto = useExplainPrefs((s) => s.auto);
  const setAuto = useExplainPrefs((s) => s.setAuto);
  const wording = defaultWording(role);
  const [refsOpen, setRefsOpen] = useState(false);

  const q = useQuery({
    queryKey: qk.explain(ids, wording, question ?? ""),
    queryFn: ({ signal }) => api.explain({ nodeIds: ids, role: role ?? "architect", wording, ...(question ? { question } : {}) }, signal),
    enabled: auto && ids.length > 0,
    staleTime: 10 * 60_000,
    retry: false,
  });

  const refs = useMemo(() => {
    if (!q.data) return [];
    const seen = new Set<string>();
    const out: EvidenceRef[] = [];
    for (const s of [...q.data.summary, ...q.data.risks]) {
      for (const ev of s.evidence) {
        const key = `${ev.kind}:${ev.id}:${ev.name}`;
        if (!seen.has(key)) {
          seen.add(key);
          out.push(ev);
        }
      }
    }
    return out;
  }, [q.data]);

  const lead = q.data?.summary[0]?.text ?? "";
  const bullets = q.data?.summary.slice(1) ?? [];

  return (
    <section aria-label="Explanation" className="rounded-lg border border-line bg-raised/50 p-3.5">
      <header className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold">{title}</h3>
      </header>
      {!auto && (
        <div className="mt-2.5">
          <Button size="sm" tone="primary" onClick={() => setAuto(true)}><Sparkles className="h-4 w-4" /> Explain</Button>
        </div>
      )}
      {auto && q.isFetching && !q.data && (
        <div className="mt-3 grid gap-2" role="status" aria-busy="true" aria-label="Writing the explanation">
          <Skeleton className="h-4" /><Skeleton className="h-4 w-5/6" /><Skeleton className="h-4 w-2/3" />
        </div>
      )}
      {auto && q.isError && (
        <div className="mt-2 text-[13px] text-danger">
          {errorText(q.error)} <Button size="sm" tone="ghost" onClick={() => void q.refetch()}>Try again</Button>
        </div>
      )}
      {auto && q.data && (
        <div className={`mt-2.5 ${q.isFetching ? "opacity-60" : ""}`} aria-live="polite">
          {lead && <p className="text-[13.5px] font-medium leading-relaxed text-ink">{lead}</p>}
          {bullets.length > 0 && (
            <ul className="mt-2 grid gap-1.5">
              {bullets.map((s, i) => (
                <li key={i} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-muted">
                  <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-55" />
                  <span>{s.text}</span>
                </li>
              ))}
            </ul>
          )}

          {q.data.risks.length > 0 && (
            <div className="mt-3 rounded-md border border-warn/30 bg-warn/10 px-3 py-2 text-[12.5px]">
              <p className="flex items-center gap-1.5 font-semibold text-warn">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden /> Watch out
              </p>
              <ul className="mt-1 grid gap-1 text-ink">
                {q.data.risks.map((r, i) => <li key={i}>{r.text}</li>)}
              </ul>
            </div>
          )}

          {refs.length > 0 && (
            <div className="mt-3 border-t border-line/70 pt-2.5">
              <button
                type="button"
                aria-expanded={refsOpen}
                onClick={() => setRefsOpen((v) => !v)}
                title={sourceLine(q.data)}
                className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-[11.5px] font-medium text-muted hover:text-ink"
              >
                <Link2 className="h-3 w-3 shrink-0" aria-hidden />
                <span>Grounded in {refs.length} graph link{refs.length === 1 ? "" : "s"}</span>
                {refsOpen ? <ChevronUp className="h-3.5 w-3.5" aria-hidden /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden />}
              </button>
              {refsOpen && (
                <div className="sx-tab-in mt-2 flex flex-wrap gap-1.5">
                  {refs.map((ev) => <EvidenceChip key={ev.ref} ev={ev} bring={bring} />)}
                </div>
              )}
            </div>
          )}

          {q.data.followUps.length > 0 && <FollowUps items={q.data.followUps} />}
        </div>
      )}
    </section>
  );
}
