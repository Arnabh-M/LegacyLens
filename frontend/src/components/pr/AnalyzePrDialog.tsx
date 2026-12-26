import { Check, Copy, GitPullRequest, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";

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
        className="ll-panel ll-dialog-in flex max-h-[86vh] w-[900px] max-w-[92vw] flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}>
        <header className="flex items-center gap-2.5 border-b border-line px-5 py-3.5">
          <GitPullRequest className="h-4 w-4 text-accent-text" aria-hidden />
          <h2 id="analyze-pr-title" className="text-[15px] font-bold">Analyze PR</h2>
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

        <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-5">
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

          {result && counts && (
            <div className="grid gap-3 border-t border-line pt-4">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="pr-kpi-strip">
                <div className="rounded-[10px] border border-line bg-raised px-3 py-2">
                  <div className="text-[11px] font-medium text-muted">Approval Gate</div>
                  <div className="ll-tone mt-0.5 font-mono text-[14px] font-bold"
                    style={{ "--tone": result.tier ? TIER_COLOR[result.tier.level] : "var(--ll-text)" } as CSSProperties}>
                    {result.tier ? tierText(result.tier) : "N/A"}
                  </div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3 py-2">
                  <div className="text-[11px] font-medium text-muted">Must change</div>
                  <div className="ll-tone mt-0.5 font-mono text-[15px] font-bold"
                    style={{ "--tone": BUCKET_COLOR.must_change } as CSSProperties}>
                    {counts.must_change}
                  </div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3 py-2">
                  <div className="text-[11px] font-medium text-muted">Must test / Safe</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold">
                    <span className="ll-tone" style={{ "--tone": BUCKET_COLOR.must_test } as CSSProperties}>{counts.must_test}</span>
                    <span className="text-muted"> / </span>
                    <span className="ll-tone" style={{ "--tone": BUCKET_COLOR.safe } as CSSProperties}>{counts.safe}</span>
                  </div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3 py-2">
                  <div className="text-[11px] font-medium text-muted">Manual audit</div>
                  <div className="ll-tone mt-0.5 font-mono text-[15px] font-bold"
                    style={{ "--tone": BUCKET_COLOR.manual_audit } as CSSProperties}>
                    {counts.manual_audit}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {result.tier && (
                  <span className="ll-tone rounded-full border border-current/40 px-2.5 py-0.5 text-xs font-semibold"
                    style={{ "--tone": TIER_COLOR[result.tier.level] } as CSSProperties}>
                    {tierText(result.tier)} ({result.tier.name})
                  </span>
                )}
                {BUCKETS.map((b) => (
                  <span key={b} className="ll-tone rounded-full border border-line bg-raised px-2.5 py-0.5 text-xs font-medium"
                    style={{ "--tone": BUCKET_COLOR[b] } as CSSProperties}>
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
                  {copied ? "Copied ✓" : "Copy Markdown"}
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
