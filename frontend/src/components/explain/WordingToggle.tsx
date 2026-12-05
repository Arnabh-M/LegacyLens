import type { Wording } from "../../api/types";

/** Business ↔ Developer wording of an explanation. */
export function WordingToggle({ value, onChange }: { value: Wording; onChange: (w: Wording) => void }) {
  const opt = (w: Wording, text: string) => (
    <button type="button" aria-pressed={value === w} onClick={() => onChange(w)}
      className={`rounded-md px-2 py-0.5 text-xs font-semibold ${value === w ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}>
      {text}
    </button>
  );
  return (
    <div role="group" aria-label="Wording" className="inline-flex shrink-0 gap-0.5 rounded-lg border border-line bg-raised p-0.5">
      {opt("business", "Business")}
      {opt("developer", "Developer")}
    </div>
  );
}
