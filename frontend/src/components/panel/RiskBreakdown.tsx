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

/** "Why 78?": the six weighted factors, each with its raw value and its share of the score. */
export function RiskBreakdown({ risk }: { risk: Risk }) {
  const b = BAND[risk.band];
  const factors = [...risk.factors].sort((x, y) => y.contribution - x.contribution);
  return (
    <section aria-labelledby="why-risk">
      <h3 id="why-risk" className="ll-section">
        Why {risk.score}? <Term k="Risk" /> <Tech>min-max · 6 factors</Tech>
      </h3>
      <ul className="grid gap-2">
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
              <div className={`h-full rounded ${b.bar}`} style={{ width: `${(f.contribution / f.weight) * 100}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted">
        Each factor is scaled 0–1 against all programs, then weighted. Total {risk.score}/100.
      </p>
    </section>
  );
}
