import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { api } from "../../api/endpoints";
import { useGraph } from "../../store/graph";
import { LineageLens } from "./LineageLens";
import { useLensResult } from "./LensView";
import { nextScope, programResult } from "./scope";

/** Data Flow → System Lineage: the selected program's own lineage, else the open result. */
export function SystemLineage() {
  const selected = useGraph((s) => s.selected);
  const open = useLensResult();
  const [scope, setScope] = useState<string | null>(() => nextScope(null, selected, new Set()));

  const q = useQuery({
    queryKey: ["lineage-scope", scope],
    enabled: scope !== null,
    queryFn: async () => {
      const [detail, around] = await Promise.all([api.node(scope!), api.neighbors(scope!, 300)]);
      return programResult(detail.node, around.nodes, around.edges);
    },
  });
  const scoped = scope !== null ? q.data : undefined;
  const inScope = useMemo(() => new Set(scoped?.nodes.map((n) => n.id) ?? []), [scoped]);

  // Only a change of selection moves the scope, so "Show the open result" sticks.
  useEffect(() => {
    setScope((current) => nextScope(current, selected, inScope));
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const result = scope !== null ? scoped : open;

  return (
    <section aria-label="Data lineage" className="flex h-full flex-col overflow-hidden bg-surface">
      <div className="flex shrink-0 items-center gap-3 border-b border-line px-4 py-1.5 text-xs text-muted">
        {scope !== null ? (
          <>
            <span className="truncate">Lineage of <span className="font-mono font-semibold text-ink">{scope.slice(scope.indexOf(":") + 1)}</span></span>
            <button type="button" onClick={() => setScope(null)}
              className="ml-auto shrink-0 font-medium text-ink underline decoration-line-strong underline-offset-2 hover:text-accent-text">
              Show {open.kind === "map" ? "exploration map" : open.title}
            </button>
          </>
        ) : (
          <span className="truncate">{open.title} · select a program to see its own lineage</span>
        )}
      </div>
      <div className="min-h-0 flex-1">
        {result ? (
          <LineageLens key={`${result.kind}:${result.startId ?? ""}:${result.title}`} result={result}
            program={scoped?.nodes[0]?.name} />
        ) : q.isError ? (
          <p className="p-6 text-[13px] text-danger">Could not load this program's lineage.</p>
        ) : (
          <p className="flex items-center gap-2 p-6 text-[13px] text-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading lineage…
          </p>
        )}
      </div>
    </section>
  );
}
