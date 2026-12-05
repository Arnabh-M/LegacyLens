import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { paramLines, tokenize, type TokenKind } from "./cypher";

const COLOUR: Record<TokenKind, string> = {
  keyword: "text-accent-text font-semibold",
  param: "text-info",
  string: "text-ok",
  comment: "text-muted italic",
  label: "text-warn",
  text: "text-ink",
};

/** The exact query the card runs, read-only, with its parameters and a copy button. */
export function CypherPanel({ cypher, params }: { cypher: string; params: Record<string, unknown> }) {
  const [copied, setCopied] = useState(false);
  const lines = paramLines(params);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${cypher}\n\n// parameters\n${lines.map((l) => `// ${l}`).join("\n")}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked: the text is still selectable */ }
  };
  return (
    <section aria-label="Cypher query" className="mt-3 rounded-[10px] border border-line bg-canvas">
      <header className="flex items-center gap-2 border-b border-line px-3 py-1.5 text-xs text-muted">
        <span className="font-semibold text-ink">Cypher</span>
        <span>read-only · runs in a read transaction with a time limit · values are parameters, never pasted in</span>
        <button type="button" onClick={() => void copy()} className="ml-auto flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-raised hover:text-ink"
          aria-label="Copy the query and its parameters">
          {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy"}
        </button>
      </header>
      <pre className="max-h-[200px] overflow-auto px-3 py-2 font-mono text-[12px] leading-relaxed" tabIndex={0}>
        {tokenize(cypher).map((t, i) => <span key={i} className={COLOUR[t.kind]}>{t.text}</span>)}
      </pre>
      {lines.length > 0 && (
        <p className="border-t border-line px-3 py-1.5 font-mono text-[12px] text-info">{lines.join("   ")}</p>
      )}
    </section>
  );
}
