import { CircleHelp } from "lucide-react";
import { useId, useState } from "react";

import { GLOSSARY } from "../../theme/glossary";

/**
 * A small "?" that explains a term in one or two sentences. Opens on hover, on keyboard focus and
 * on click (touch), so it works without a mouse.
 */
export function Term({ k, className = "" }: { k: string; className?: string }) {
  const entry = GLOSSARY[k];
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!entry) return null;
  return (
    <span className={`relative inline-flex align-middle ${className}`}
      onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button type="button" aria-label={`What is ${entry.term}?`} aria-describedby={open ? id : undefined}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen((o) => !o)}
        className="rounded-full text-muted hover:text-ink">
        <CircleHelp className="h-3.5 w-3.5" aria-hidden />
      </button>
      {open && (
        <span id={id} role="tooltip"
          className="ll-panel ll-enter absolute left-1/2 top-6 z-50 w-72 -translate-x-1/2 p-3 text-left text-[13px] font-normal normal-case tracking-normal text-ink">
          <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">Glossary</span>
          <span className="mt-1 block font-semibold">
            {entry.term}{entry.aka && <span className="font-normal text-muted"> · {entry.aka}</span>}
          </span>
          <span className="mt-1 block leading-relaxed text-muted">{entry.text}</span>
          {entry.see && <span className="mt-2 block text-info">See also: {entry.see.map((s) => GLOSSARY[s]?.term ?? s).join(" · ")}</span>}
        </span>
      )}
    </span>
  );
}
