import { HelpCircle } from "lucide-react";

import type { RiskBreakdown as Risk } from "../../api/types";
import { Term } from "../ui/Term";
import { Tech } from "../ui/TypeBadge";

const BAND = {
  high: { text: "text-danger", bar: "bg-danger", label: "High" },
  medium: { text: "text-warn", bar: "bg-warn", label: "Medium" },
  low: { text: "text-ok", bar: "bg-ok", label: "Low" },
};

export function RiskBadge({ score, band }: { score: number; band: Risk["band"] }) {
  const b = BAND[band];
  return (
    <span className={`inline-flex h-6 items-center gap-1 rounded-full border border-current/40 px-2 text-xs font-semibold ${b.text}`}>
      {band === "high" ? "▲" : band === "medium" ? "■" : "●"} {b.label} risk · {score}
    </span>
  );
}

const GLOSS: Record<string, string> = { fanIn: "FanIn", fanOut: "FanOut" };
const FORMULA_HINT = "Min-max across 6 factors, each scaled 0–1 against all programs and weighted to 100.";

/** Risk breakdown: clean header with score badge & methodology tooltip, plus the 6 weighted factor bars. */
export function RiskBreakdown({ risk }: { risk: Risk }) {
  const b = BAND[risk.band];
  const factors = [...risk.factors].sort((x, y) => y.contribution - x.contribution);
  return (
    <section aria-labelledby="why-risk">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 id="why-risk" className="ll-section !mb-0">Risk Breakdown</h3>
        <div className="flex items-center gap-1.5">
          <span className={`font-mono text-[12px] font-semibold ${b.text}`}>{risk.score} / 100</span>
          <button
            type="button"
            title={FORMULA_HINT}
            aria-label={FORMULA_HINT}
            className="inline-flex h-5 w-5 items-center justify-center text-muted hover:text-ink"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      </div>
      <ul className="grid gap-2.5">
        {factors.map((f) => (
          <li key={f.key}>
            <div className="flex items-center justify-between text-[13px]">
              <span className="flex items-center gap-1.5">
                {f.label} <Tech>{f.value}</Tech> {GLOSS[f.key] && <Term k={GLOSS[f.key]!} />}
              </span>
              <span className="font-mono text-xs">
                {f.contribution.toFixed(1)}<span className="text-muted"> / {f.weight}</span>
              </span>
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded bg-raised" role="presentation">
              <div className={`h-full rounded transition-[width] duration-[360ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${b.bar}`} style={{ width: `${(f.contribution / f.weight) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
