import { Check, Copy, GitPullRequest, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import { BUCKETS, BUCKET_COLOR, BUCKET_TEXT, TIER_COLOR, tierText } from "../impact/actions";
import { Button } from "../ui/Button";
import { useFocusTrap } from "../ui/useFocusTrap";
import { aggregatePrBuckets, usePrDialog } from "./pr";

/** Dry-run PR diff analyzer modal (Item 5). Never posts to GitHub. */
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/60 p-6" onClick={() => setOpen(false)}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="analyze-pr-title"
        className="ll-panel ll-enter flex max-h-[90vh] w-[880px] max-w-full flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-2.5 border-b border-line px-4 py-3">
          <GitPullRequest className="h-4 w-4 text-accent-text" aria-hidden />
          <h2 id="analyze-pr-title" className="font-bold">Analyze PR</h2>
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-raised px-2 py-0.5 text-[11px] font-semibold text-muted">
            <ShieldCheck className="h-3 w-3 text-ok" /> Dry-Run Only (No Public Post)
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button size="sm" onClick={() => void loadSample()} disabled={busy}>
              <Sparkles className="h-3.5 w-3.5" /> Load Sample PR
            </Button>
            <Button size="sm" tone="ghost" aria-label="Close" onClick={() => setOpen(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4">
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
            <div className="flex flex-wrap items-center gap-3">
              <Button size="sm" tone="primary" onClick={() => void runAnalysis()} disabled={busy || (!prUrl.trim() && !diff.trim())}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Run Dry-Run Impact
              </Button>
              {sampleTitle && <span className="text-xs text-muted">{sampleTitle}</span>}
              {error && <span className="text-xs text-danger">{error}</span>}
            </div>
          </div>

          {result && (
            <div className="grid gap-3 border-t border-line pt-3">
              <div className="flex flex-wrap items-center gap-2">
                {result.tier && (
                  <span className="rounded-full border border-current/40 px-2.5 py-0.5 text-xs font-semibold"
                    style={{ color: TIER_COLOR[result.tier.level] }}>
                    {tierText(result.tier)} ({result.tier.name})
                  </span>
                )}
                {counts && BUCKETS.map((b) => (
                  <span key={b} className="rounded-full border border-line bg-raised px-2.5 py-0.5 text-xs font-medium"
                    style={{ color: BUCKET_COLOR[b] }}>
                    {counts[b]} {BUCKET_TEXT[b].label}
                  </span>
                ))}
              </div>

              {result.notes.length > 0 && (
                <ul className="list-disc pl-5 text-xs text-muted">
                  {result.notes.map((n, i) => <li key={i}>{n}</li>)}
                </ul>
              )}

              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                  GitHub Audit Comment Preview (Dry-Run)
                </span>
                <Button size="sm" onClick={() => void copyMd()}>
                  {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied Markdown" : "Copy Markdown"}
                </Button>
              </div>
              <pre className="max-h-60 overflow-auto whitespace-pre-wrap rounded-[10px] border border-line bg-raised p-3 font-mono text-[12px] text-ink">
                {result.markdownComment}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
