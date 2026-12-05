import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";

import { errorText } from "../../api/client";
import { api, qk } from "../../api/endpoints";
import type { Sentence, Wording } from "../../api/types";
import { useExplainPrefs } from "../../store/explain";
import { useSession } from "../../store/session";
import { FollowUps } from "../ask/FollowUps";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Toaster";
import { EvidenceChip } from "./EvidenceChip";
import { defaultWording, sourceLine } from "./evidence";
import { WordingToggle } from "./WordingToggle";

/**
 * A grounded explanation (BUILD_PLAN §12): short sentences, each followed by the graph items it
 * is based on (click one to see it on the map), risks to watch, and questions to ask next.
 * Written by the LLM when a key is set, otherwise by rules; the footer says which.
 */
export function ExplanationPanel({ ids, question, bring, title = "Explain in plain English" }: {
  ids: string[]; question?: string; bring?: (ids: string[]) => Promise<void>; title?: string;
}) {
  const role = useSession((s) => s.role);
  const auto = useExplainPrefs((s) => s.auto);
  const setAuto = useExplainPrefs((s) => s.setAuto);
  const [wording, setWording] = useState<Wording>(defaultWording(role));
  const q = useQuery({
    queryKey: qk.explain(ids, wording, question ?? ""),
    queryFn: ({ signal }) => api.explain({ nodeIds: ids, role: role ?? "architect", wording, ...(question ? { question } : {}) }, signal),
    enabled: auto && ids.length > 0,
    staleTime: 10 * 60_000,
    retry: false,
  });

  return (
    <section aria-label="Explanation" className="rounded-xl border border-line p-3.5">
      <header className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
        <h3 className="min-w-0 flex-1 truncate text-[13px] font-semibold">{title}</h3>
        <WordingToggle value={wording} onChange={setWording} />
      </header>
      {!auto && (
        <div className="mt-2">
          <p className="text-xs text-muted">Every sentence shows the graph items it is based on. Written by AI when a key is set, otherwise from the graph by rules.</p>
          <Button className="mt-2" size="sm" tone="primary" onClick={() => setAuto(true)}><Sparkles className="h-4 w-4" /> Explain</Button>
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
        <div className={`mt-2 ${q.isFetching ? "opacity-60" : ""}`} aria-live="polite">
          <Sentences items={q.data.summary} bring={bring} />
          {q.data.risks.length > 0 && (
            <>
              <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-warn"><AlertTriangle className="h-3.5 w-3.5" aria-hidden /> Watch out</p>
              <Sentences items={q.data.risks} bring={bring} />
            </>
          )}
          {q.data.followUps.length > 0 && <FollowUps items={q.data.followUps} />}
          <p className="mt-3 flex items-start gap-1.5 text-[11.5px] text-muted">
            <ShieldCheck className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden /> {sourceLine(q.data)}
          </p>
        </div>
      )}
    </section>
  );
}

function Sentences({ items, bring }: { items: Sentence[]; bring?: (ids: string[]) => Promise<void> }) {
  return (
    <ul className="grid gap-1.5">
      {items.map((s, i) => (
        <li key={i} className="text-[13.5px] leading-relaxed">
          {s.text}{" "}
          {s.evidence.map((ev) => <EvidenceChip key={ev.ref} ev={ev} bring={bring} />)}
        </li>
      ))}
    </ul>
  );
}
