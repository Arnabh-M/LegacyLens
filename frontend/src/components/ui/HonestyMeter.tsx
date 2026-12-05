import type { GraphEdge } from "../../api/types";
import { honesty } from "../impact/summary";
import { Term } from "./Term";

const HINT = "Certain: read directly from code. Inferred: deduced. Unresolved: the target couldn't be worked out.";

/** The confidence honesty meter (BUILD_PLAN 13.4): how many links on screen are certain.
 * `full` = the drawer version with counts; `compact` = one line for the lens bar. */
export function HonestyMeter({ edges, variant = "full" }: { edges: Pick<GraphEdge, "confidence">[]; variant?: "full" | "compact" }) {
  const h = honesty(edges);
  const bar = (
    <span className={`flex overflow-hidden rounded bg-raised ${variant === "full" ? "mt-1 h-2 w-full" : "h-1.5 w-14"}`} role="img"
      aria-label={`${h.certain} certain, ${h.inferred} inferred, ${h.unresolved} unresolved links`}>
      <span className="bg-ok" style={{ width: `${h.share.certain * 100}%` }} />
      <span className="bg-warn" style={{ width: `${h.share.inferred * 100}%` }} />
      <span className="bg-danger" style={{ width: `${h.share.unresolved * 100}%` }} />
    </span>
  );
  if (variant === "compact") {
    if (!h.total) return null;
    return (
      <span className="flex items-center gap-2 whitespace-nowrap px-2 text-xs text-muted"
        title={`${h.pct}% of the ${h.total} links in this view are certain: ${h.certain} certain, ${h.inferred} inferred, ${h.unresolved} unresolved. ${HINT}`}>
        {bar}<span><span className="font-semibold text-ink">{h.pct}%</span> certain</span>
      </span>
    );
  }
  return (
    <div title={HINT}>
      <p className="flex justify-between text-xs"><span className="font-semibold">{h.total ? `${h.pct}% of links in this view are certain` : "No links in this view"}</span> <Term k="Confidence" /></p>
      {bar}
      <p className="mt-1 text-xs text-muted">
        {h.certain} certain · {h.inferred} inferred <span aria-hidden>(dashed)</span> · {h.unresolved} unresolved <span aria-hidden>(dotted)</span>
      </p>
    </div>
  );
}
