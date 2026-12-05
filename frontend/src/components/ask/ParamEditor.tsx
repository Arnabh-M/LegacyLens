import { useState } from "react";

import type { ParamSpec, ParamValue } from "../../api/types";
import { Button } from "../ui/Button";

const ENUM_TEXT: Record<string, string> = {
  length: "Length change", type: "Type change", rename: "Rename", delete: "Remove the field",
  up: "Upstream", down: "Downstream", both: "Both", programs: "Programs", fields: "Data items",
};

/** Edit a template's settings (hops, how many, kind of change). Names are changed via the chips.
 * The server validates every value again and rebuilds the query from the template. */
export function ParamEditor({ spec, onApply, busy }: {
  spec: ParamSpec[]; onApply: (edits: Record<string, ParamValue>) => void; busy: boolean;
}) {
  const editable = spec.filter((p) => p.kind !== "entity");
  const [values, setValues] = useState<Record<string, ParamValue>>(() =>
    Object.fromEntries(editable.map((p) => [p.name, p.value])));
  if (!editable.length) return <p className="mt-3 text-[13px] text-muted">This question has no settings. Change the names with the chips above.</p>;
  const set = (name: string, v: ParamValue) => setValues({ ...values, [name]: v });
  return (
    <form className="mt-3 flex flex-wrap items-end gap-3 rounded-[10px] border border-line bg-raised/50 p-3"
      onSubmit={(e) => { e.preventDefault(); onApply(values); }}>
      {editable.map((p) => (
        <label key={p.name} className="grid gap-1 text-xs text-muted">
          {p.label}
          {p.kind === "int" && (
            <input type="number" min={p.min ?? undefined} max={p.max ?? undefined} value={values[p.name] ?? ""}
              onChange={(e) => set(p.name, e.target.value === "" ? null : Number(e.target.value))}
              className="h-8 w-24 rounded-lg border border-line bg-surface px-2 text-[13px] text-ink" />
          )}
          {p.kind === "enum" && (
            <select value={String(values[p.name] ?? "")} onChange={(e) => set(p.name, e.target.value)}
              className="h-8 rounded-lg border border-line bg-surface px-2 text-[13px] text-ink">
              {p.options.map((o) => <option key={o} value={o}>{ENUM_TEXT[o] ?? o}</option>)}
            </select>
          )}
          {p.kind === "text" && (
            <input value={String(values[p.name] ?? "")} placeholder="e.g. 9(12)" maxLength={40}
              onChange={(e) => set(p.name, e.target.value)}
              className="h-8 w-32 rounded-lg border border-line bg-surface px-2 font-mono text-[13px] text-ink" />
          )}
        </label>
      ))}
      <Button type="submit" size="sm" tone="primary" disabled={busy}>Apply and run</Button>
    </form>
  );
}
