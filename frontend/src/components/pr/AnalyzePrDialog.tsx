import { Check, ChevronDown, ChevronUp, Copy, GitPullRequest, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import { BUCKET_COLOR, TIER_COLOR, tierText } from "../impact/actions";
import { Button } from "../ui/Button";
import { useFocusTrap } from "../ui/useFocusTrap";
import { aggregatePrBuckets, usePrDialog } from "./pr";

/** Dry-run PR diff analyzer modal (Item 5 & Item 13). Never posts to GitHub. */
export function AnalyzePrDialog() {
  const open = usePrDialog((s) => s.open);
  const prUrl = usePrDialog((s) => s.prUrl);
  const diff = usePrDialog((s) => s.diff);
  const sampleTitle = usePrDialog((s) => s.sampleTitle);
  const result = usePrDialog((s) => s.result);
  const error = usePrDialog((s) => s.error);
  const copied = usePrDialog((s) => s.copied);
  const setOpen = usePrDialog((s) => s.setOpen);
  const setPrUrl = usePrDialog((s) => s.setPrUrl);
  const setDiff = usePrDialog((s) => s.setDiff);
  const loadSampleText = usePrDialog((s) => s.loadSampleText);
  const setResult = usePrDialog((s) => s.setResult);
  const setError = usePrDialog((s) => s.setError);
  const setCopied = usePrDialog((s) => s.setCopied);

  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, open);
  const [busy, setBusy] = useState(false);
  const [editingInput, setEditingInput] = useState(true);
  const [mdMode, setMdMode] = useState<"preview" | "raw">("preview");

  useEffect(() => {
    if (result) {
      setEditingInput(false);
      setMdMode("preview");
    } else {
      setEditingInput(true);
    }
  }, [result]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [open, setOpen]);

  if (!open) return null;

  const loadSample = async () => {
    setBusy(true);
    setResult(null);
    setError(null);
    try {
      const s = await api.prSample();
      loadSampleText(s.diff, s.title);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const runAnalysis = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.analyzePr({
        prUrl: prUrl.trim() || null,
        diff: prUrl.trim() ? null : diff,
        includeInferred: true,
      });
      setResult(res);
    } catch (err) {
      setResult(null);
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  const copyMd = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result.markdownComment);
      setCopied(true);
      setTimeout(() => usePrDialog.getState().setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  const counts = result ? aggregatePrBuckets(result.impacts) : null;
  const lineCount = diff.trim() ? diff.trim().split(/\r?\n/).length : 0;
  const summaryLabel = sampleTitle
    || (prUrl.trim() ? prUrl.trim() : null)
    || (result?.filesChanged.length ? result.filesChanged.join(", ") : "Custom unified diff");
  const showInputs = !result || editingInput;

  return (
    <div data-modal-backdrop className="sx-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-6 backdrop-blur-[2px]" onClick={() => setOpen(false)}>
      <div ref={box} data-modal-dialog role="dialog" aria-modal="true" aria-labelledby="analyze-pr-title"
        className="ll-panel sx-pop-in flex max-h-[86vh] w-[900px] max-w-[92vw] flex-col overflow-hidden border border-line-strong bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
          <GitPullRequest className="h-4 w-4 text-accent-text" aria-hidden />
          <h2 id="analyze-pr-title" className="text-[15px] font-bold">Analyze PR</h2>
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-raised px-2.5 py-0.5 text-[11px] font-semibold text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-ok" /> Dry-Run Only (No Public Post)
          </span>
          <div className="ml-auto flex items-center gap-2">
            {!result && (
              <Button size="sm" onClick={() => void loadSample()} disabled={busy}>
                <Sparkles className="h-3.5 w-3.5" /> Load Sample PR
              </Button>
            )}
            <Button size="sm" tone="ghost" aria-label="Close" title="Close (Esc)" onClick={() => setOpen(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-5">
          {result && !editingInput && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-[10px] border border-line bg-raised px-3.5 py-2">
              <span className="min-w-0 flex-1 truncate font-mono text-[12px] font-semibold text-ink" title={summaryLabel}>
                {summaryLabel}
              </span>
              {lineCount > 0 && (
                <span className="shrink-0 font-mono text-[11.5px] text-muted">{lineCount} lines</span>
              )}
              <Button size="sm" tone="ghost" onClick={() => setEditingInput(true)}>
                Edit diff <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              </Button>
              <Button size="sm" onClick={() => void loadSample()} disabled={busy}>
                <Sparkles className="h-3.5 w-3.5" /> Load Sample PR
              </Button>
            </div>
          )}

          {showInputs && (
            <div className="grid gap-2.5">
              <label className="grid gap-1 text-xs font-semibold text-muted">
                GitHub PR or .diff URL (read-only fetch, optional)
                <input
                  type="url"
                  value={prUrl}
                  onChange={(e) => setPrUrl(e.target.value)}
                  placeholder="https://github.com/aws-samples/aws-mainframe-modernization-carddemo/pull/12"
                  className="rounded-lg border border-line bg-raised px-3 py-1.5 font-mono text-[12.5px] text-ink outline-none focus:border-accent"
                />
              </label>
              <label className="grid gap-1 text-xs font-semibold text-muted">
                Or paste unified diff (git diff)
                <textarea
                  rows={6}
                  value={diff}
                  onChange={(e) => setDiff(e.target.value)}
                  placeholder="Paste unified diff touching COBOL copybook PIC clauses..."
                  className="rounded-lg border border-line bg-raised p-2.5 font-mono text-[12px] text-ink outline-none focus:border-accent"
                />
              </label>
              <div className="flex flex-wrap items-center gap-2.5">
                <Button size="sm" tone="primary" onClick={() => void runAnalysis()} disabled={busy || (!prUrl.trim() && !diff.trim())}>
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Run Dry-Run Impact
                </Button>
                {result && (
                  <>
                    <Button size="sm" onClick={() => void loadSample()} disabled={busy}>
                      <Sparkles className="h-3.5 w-3.5" /> Load Sample PR
                    </Button>
                    <Button size="sm" tone="ghost" onClick={() => setEditingInput(false)}>
                      Hide diff <ChevronUp className="h-3.5 w-3.5" aria-hidden />
                    </Button>
                  </>
                )}
                {sampleTitle && <span className="text-xs text-muted">{sampleTitle}</span>}
                {error && <span className="text-xs text-danger">{error}</span>}
              </div>
            </div>
          )}

          {result && counts && (
            <div className={`grid gap-3.5 ${showInputs ? "border-t border-line pt-4" : ""}`}>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" data-testid="pr-kpi-strip">
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Approval Gate</div>
                  <div className="ll-tone mt-0.5 font-mono text-[14px] font-bold"
                    style={{ "--tone": result.tier ? TIER_COLOR[result.tier.level] : "var(--ll-text)" } as CSSProperties}>
                    {result.tier ? tierText(result.tier) : "N/A"}
                  </div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Must change</div>
                  <div className="ll-tone mt-0.5 font-mono text-[15px] font-bold"
                    style={{ "--tone": BUCKET_COLOR.must_change } as CSSProperties}>
                    {counts.must_change}
                  </div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Must test / Safe</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold">
                    <span className="ll-tone" style={{ "--tone": BUCKET_COLOR.must_test } as CSSProperties}>{counts.must_test}</span>
                    <span className="text-muted"> / </span>
                    <span className="ll-tone" style={{ "--tone": BUCKET_COLOR.safe } as CSSProperties}>{counts.safe}</span>
                  </div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Manual audit</div>
                  <div className="ll-tone mt-0.5 font-mono text-[15px] font-bold"
                    style={{ "--tone": BUCKET_COLOR.manual_audit } as CSSProperties}>
                    {counts.manual_audit}
                  </div>
                </div>
              </div>

              {result.notes.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-muted">
                  {result.notes.map((n, i) => <li key={i}>{n}</li>)}
                </ul>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                  GitHub Audit Comment Preview (Dry-Run)
                </span>
                <div className="flex items-center gap-2">
                  <div role="group" aria-label="Markdown view" className="inline-flex items-center gap-0.5 rounded-lg border border-line bg-raised p-0.5">
                    {(["preview", "raw"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={mdMode === m}
                        onClick={() => setMdMode(m)}
                        className={`rounded-md px-2.5 py-0.5 text-xs font-semibold capitalize ${
                          mdMode === m ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                  <Button size="sm" onClick={() => void copyMd()}>
                    {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? "Copied ✓" : "Copy Markdown"}
                  </Button>
                </div>
              </div>

              {mdMode === "preview" ? (
                <div className="max-h-72 overflow-auto rounded-[10px] border border-line bg-raised p-4 text-[13px] leading-relaxed text-ink">
                  <MarkdownPreview md={result.markdownComment} />
                </div>
              ) : (
                <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-[10px] border border-line bg-raised p-3.5 font-mono text-[12px] text-ink">
                  {result.markdownComment}
                </pre>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Render a subset of GitHub-flavored Markdown safely in JSX (no dangerouslySetInnerHTML). */
function MarkdownPreview({ md }: { md: string }) {
  const lines = md.split(/\r?\n/);
  const nodes: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }

    const hMatch = /^(#{1,3})\s+(.*)$/.exec(line);
    if (hMatch) {
      const level = hMatch[1]!.length;
      const cls = level === 1 ? "text-[15px] font-bold" : level === 2 ? "text-[14px] font-bold border-b border-line pb-1" : "text-[13px] font-bold";
      nodes.push(<h4 key={`h-${i}`} className={`${cls} text-ink`}>{renderInline(hMatch[2]!)}</h4>);
      i++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      const items: { indent: number; text: string; key: number }[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]!)) {
        const m = /^(\s*)[-*]\s+(.*)$/.exec(lines[i]!)!;
        items.push({ indent: m[1]!.length, text: m[2]!, key: i });
        i++;
      }
      nodes.push(
        <ul key={`ul-${items[0]!.key}`} className="grid gap-1">
          {items.map((it) => (
            <li key={it.key} className={`flex items-start gap-2 ${it.indent >= 2 ? "ml-5 text-[12.5px] text-muted" : "text-[13px] text-ink"}`}>
              <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-60" />
              <span className="min-w-0 flex-1">{renderInline(it.text)}</span>
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    nodes.push(<p key={`p-${i}`} className="text-[13px] text-ink">{renderInline(line)}</p>);
    i++;
  }

  return <div className="grid gap-2.5">{nodes}</div>;
}

function renderInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let k = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > last) parts.push(<Fragment key={k++}>{text.slice(last, match.index)}</Fragment>);
    const tok = match[0]!;
    if (tok.startsWith("**") && tok.endsWith("**")) {
      const inner = tok.slice(2, -2);
      parts.push(<strong key={k++} className="font-semibold text-ink">{renderInlineCodeOnly(inner)}</strong>);
    } else if (tok.startsWith("`") && tok.endsWith("`")) {
      parts.push(
        <code key={k++} className="rounded border border-line bg-surface px-1.5 py-px font-mono text-[11.5px] text-ink">
          {tok.slice(1, -1)}
        </code>,
      );
    }
    last = match.index + tok.length;
  }
  if (last < text.length) parts.push(<Fragment key={k++}>{text.slice(last)}</Fragment>);
  return parts;
}

function renderInlineCodeOnly(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const codeRe = /(`[^`]+`)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let k = 0;
  while ((match = codeRe.exec(text)) !== null) {
    if (match.index > last) out.push(<Fragment key={k++}>{text.slice(last, match.index)}</Fragment>);
    out.push(
      <code key={k++} className="rounded border border-line bg-surface px-1.5 py-px font-mono text-[11.5px] font-semibold text-ink">
        {match[0]!.slice(1, -1)}
      </code>,
    );
    last = match.index + match[0]!.length;
  }
  if (last < text.length) out.push(<Fragment key={k++}>{text.slice(last)}</Fragment>);
  return out;
}
