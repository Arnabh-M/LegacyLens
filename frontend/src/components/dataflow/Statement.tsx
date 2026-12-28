import { fileName, lineLabel } from "./model";
import type { DfSite } from "./types";

/** One statement, exactly as the backend returned it, with its file name and lines. */
export function Statement({ site }: { site: DfSite }) {
  const ev = site.evidence;
  return (
    <div>
      <p className="sx-mono mb-1 text-[11px] text-[var(--sx-ink-muted)]">{fileName(ev.file)} · {lineLabel(ev)}{site.paragraph ? ` · ${site.paragraph}` : ""}</p>
      <div className="flex border border-[var(--sx-ink)] bg-[var(--sx-surface-alt)] font-mono text-[11.5px] leading-[1.55]">
        <span className="select-none border-r border-[var(--sx-hairline)] px-2 py-1.5 text-right text-[var(--sx-ink-muted)]">{ev.startLine}</span>
        <code className="min-w-0 whitespace-pre-wrap break-words px-2.5 py-1.5">{site.text}</code>
      </div>
      {ev.endLine > ev.startLine && (
        <p className="mt-1 text-[11px] text-[var(--sx-ink-muted)]">The statement spans lines {ev.startLine}–{ev.endLine}; shown on one line.</p>
      )}
    </div>
  );
}
