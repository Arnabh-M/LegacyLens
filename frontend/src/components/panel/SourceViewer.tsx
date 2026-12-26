import { Check, Code2, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";

import type { NodeDetail } from "../../api/types";
import { buildSourceLines, lineRangeLabel } from "./source";

/** Read-only COBOL source snippet viewer with exact line numbers, highlights, copy, and GitHub link. */
export function SourceViewer({ detail }: { detail: NodeDetail }) {
  const [copied, setCopied] = useState(false);
  if (!detail.source) return null;

  const lines = buildSourceLines(detail.source, detail.snippetStartLine, detail.startLine, detail.endLine);
  const range = lineRangeLabel(detail.startLine, detail.endLine);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(detail.source ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <section aria-labelledby="source-heading" data-testid="source-viewer">
      <div className="mb-1.5 flex flex-wrap items-center gap-2">
        <h3 id="source-heading" className="ll-section !mb-0 flex items-center gap-1.5">
          <Code2 className="h-3.5 w-3.5" aria-hidden /> Source
        </h3>
        {detail.sourceFile && (
          <span className="min-w-0 truncate font-mono text-[11.5px] text-muted" title={detail.sourceFile}>
            {detail.sourceFile}{range ? ` · ${range}` : ""}
          </span>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void copy()}
            className="inline-flex items-center gap-1 rounded border border-line bg-raised px-2 py-0.5 text-[11px] text-muted hover:text-ink"
          >
            {copied ? <Check className="h-3 w-3 text-ok" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied ✓" : "Copy"}
          </button>
          {detail.sourceUrl && (
            <a
              href={detail.sourceUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded border border-line bg-raised px-2 py-0.5 text-[11px] text-muted hover:text-ink"
            >
              GitHub <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      <div className="max-h-[420px] overflow-auto rounded-[10px] border border-line bg-raised font-mono text-[11.5px] leading-[1.55]">
        {lines.map((ln) => (
          <div
            key={ln.no}
            data-highlighted={ln.highlighted ? "true" : undefined}
            className={`flex px-2.5 ${ln.highlighted ? "bg-accent/15 text-ink" : "text-muted"}`}
          >
            <span className="mr-3 w-9 shrink-0 select-none text-right opacity-60">{ln.no}</span>
            <span className="whitespace-pre text-ink">{ln.text}</span>
          </div>
        ))}
      </div>
    </section>
  );
}
