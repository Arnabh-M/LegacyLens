import { Loader2, PlugZap } from "lucide-react";
import { useCallback, useEffect, useState } from "react";

import { fetchHealth } from "../../api/health";
import { useNet } from "../../store/net";
import { useUi } from "../../store/ui";
import { Button } from "../ui/Button";

const TEXT = {
  server: "Lost the connection to the LegacyLens server. Is Docker still running?",
  neo4j: "The server is up but can't reach Neo4j. Check the Neo4j container (or your Aura instance).",
};

/** One calm banner instead of a toast per failed call: it checks again every 4 s by itself,
 * has Retry, and goes away on the next good answer. */
export function ConnectionBanner() {
  const outage = useNet((s) => s.outage);
  const [checking, setChecking] = useState(false);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const h = await fetchHealth();
      if (h.neo4j === "reachable") {
        useNet.getState().restored();
        useUi.getState().toast("Connected again. Repeat the last action if it didn't finish.");
      } else useNet.getState().failed("neo4j");
    } catch {
      useNet.getState().failed("server");
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!outage) return;
    const t = setInterval(() => void check(), 4000);
    return () => clearInterval(t);
  }, [outage, check]);

  if (!outage) return null;
  return (
    <div role="alert" className="ll-panel ll-enter absolute left-1/2 top-3 z-40 flex w-[620px] max-w-[90%] -translate-x-1/2 items-center gap-3 px-4 py-2.5 text-[13px]">
      <PlugZap className="h-4 w-4 shrink-0 text-danger" aria-hidden />
      <span className="flex-1">{TEXT[outage]} <span className="text-muted">Checking again every few seconds.</span></span>
      <Button size="sm" onClick={() => void check()} disabled={checking}>
        {checking && <Loader2 className="h-4 w-4 animate-spin" />} Retry now
      </Button>
    </div>
  );
}

/** Dev mode only (BUILD_PLAN §14): the server time of the last API call. */
export function QueryTime() {
  const last = useNet((s) => s.last);
  if (!import.meta.env.DEV || !last) return null;
  return (
    <span className="font-mono text-[11px] text-muted" title={`Server time of the last call: ${last.path}`}>
      query {last.ms} ms
    </span>
  );
}
