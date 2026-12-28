import { ArrowUpRight, Check, ChevronDown, ClipboardList, Copy, Download, Loader2, RefreshCw, ShieldCheck, Trash2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { errorText } from "../../api/client";
import { api } from "../../api/endpoints";
import type { AuditLogResponse, OrphanKind, OrphansResponse } from "../../api/types";
import type { GraphActions } from "../graph/useGraphActions";
import { Button } from "../ui/Button";
import { useFocusTrap } from "../ui/useFocusTrap";
import { auditLogMarkdown, filterOrphans, orphansMarkdown, useAuditDialog } from "./audit";

const KINDS: { id: OrphanKind; label: string }[] = [
  { id: "all", label: "All" },
  { id: "programs", label: "Programs" },
  { id: "fields", label: "Fields" },
  { id: "copybooks", label: "Copybooks" },
];

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  });
}

function triggerDownload(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Junk Finder & Compliance Audit Log modal (Item 7 & Item 13, read-only). */
export function OrphansAuditDialog({ actions }: { actions: GraphActions }) {
  const open = useAuditDialog((s) => s.open);
  const tab = useAuditDialog((s) => s.tab);
  const setTab = useAuditDialog((s) => s.setTab);
  const close = useAuditDialog((s) => s.close);
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, open);

  const [orphans, setOrphans] = useState<OrphansResponse | null>(null);
  const [audit, setAudit] = useState<AuditLogResponse | null>(null);
  const [kind, setKind] = useState<OrphanKind>("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onDown = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) setExportOpen(false);
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [exportOpen]);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [o, a] = await Promise.all([api.orphans("all"), api.auditLog(100)]);
      setOrphans(o);
      setAudit(a);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    setCopied(false);
    setExportOpen(false);
    void load();
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (exportOpen) { setExportOpen(false); return; }
        close();
      }
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [open, close, load, exportOpen]);

  if (!open) return null;

  const filtered = orphans ? filterOrphans(orphans.items, kind, query) : [];

  const copyMd = async () => {
    const md = tab === "orphans"
      ? (orphans ? orphansMarkdown(orphans, new Date()) : "")
      : (audit ? auditLogMarkdown(audit, new Date()) : "");
    if (!md) return;
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked */ }
  };

  return (
    <div data-modal-backdrop className="sx-fade-in fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-6 backdrop-blur-[2px]" onClick={close}>
      <div ref={box} data-modal-dialog role="dialog" aria-modal="true" aria-labelledby="audit-dialog-title"
        className="ll-panel sx-pop-in flex max-h-[86vh] w-[900px] max-w-[92vw] flex-col overflow-hidden border border-line-strong bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}>
        <header className="flex flex-nowrap items-center gap-2.5 border-b border-line px-5 py-3.5">
          <h2 id="audit-dialog-title" className="shrink-0 whitespace-nowrap text-[15px] font-bold">Junk Finder &amp; Audit Log</h2>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-line bg-raised px-2.5 py-0.5 text-[11px] font-semibold text-muted">
            <ShieldCheck className="h-3.5 w-3.5 text-ok" aria-hidden /> Read-Only
          </span>
          <div role="tablist" className="ml-1 flex shrink-0 items-center gap-1 rounded-lg border border-line bg-raised p-0.5">
            <button type="button" role="tab" aria-selected={tab === "orphans"} onClick={() => setTab("orphans")}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold ${tab === "orphans" ? "bg-surface text-ink" : "text-muted hover:text-ink"}`}>
              <Trash2 className="h-3.5 w-3.5" /> Junk Finder {orphans ? `(${orphans.counts.total})` : ""}
            </button>
            <button type="button" role="tab" aria-selected={tab === "audit"} onClick={() => setTab("audit")}
              className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold ${tab === "audit" ? "bg-surface text-ink" : "text-muted hover:text-ink"}`}>
              <ClipboardList className="h-3.5 w-3.5" /> Audit Log {audit ? `(${audit.summary.verifiedCount + audit.summary.eventCount})` : ""}
            </button>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <Button size="sm" onClick={() => void load()} disabled={busy} title="Refresh">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Refresh
            </Button>
            <div ref={exportRef} className="relative">
              <Button size="sm" aria-haspopup="menu" aria-expanded={exportOpen}
                onClick={() => setExportOpen((v) => !v)}
                disabled={busy || (!orphans && !audit)}>
                {copied ? <Check className="h-3.5 w-3.5 text-ok" /> : <Download className="h-3.5 w-3.5" />}
                {copied ? "Copied ✓" : "Export"}
                <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              </Button>
              {exportOpen && (
                <div role="menu" aria-label="Export options"
                  className="ll-panel sx-pop-in absolute right-0 top-9 z-30 w-48 rounded-lg border border-line-strong bg-surface p-1 text-xs shadow-xl">
                  <button type="button" role="menuitem"
                    onClick={() => { void copyMd(); setExportOpen(false); }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-ink hover:bg-raised">
                    <Copy className="h-3.5 w-3.5 text-muted" aria-hidden /> Copy Markdown (.md)
                  </button>
                  {tab === "audit" && audit && (
                    <button type="button" role="menuitem"
                      onClick={() => { triggerDownload("legacylens-audit-log.json", JSON.stringify(audit, null, 2), "application/json"); setExportOpen(false); }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-ink hover:bg-raised">
                      <Download className="h-3.5 w-3.5 text-muted" aria-hidden /> Download JSON (.json)
                    </button>
                  )}
                </div>
              )}
            </div>
            <Button size="sm" tone="ghost" aria-label="Close" title="Close (Esc)" onClick={close}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {error && <p className="mb-3 text-xs text-danger">{error}</p>}

          {tab === "orphans" && orphans && (
            <div className="grid gap-3.5">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" data-testid="orphans-kpi-strip">
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Programs</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">{orphans.counts.programs}</div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Fields</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">{orphans.counts.fields}</div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Copybooks</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">{orphans.counts.copybooks}</div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Total Candidates</div>
                  <div className="ll-tone mt-0.5 font-mono text-[15px] font-bold"
                    style={{ "--tone": orphans.counts.total > 0 ? "var(--ll-warn)" : "var(--sx-safe-text, var(--ll-ok))" } as React.CSSProperties}>
                    {orphans.counts.total}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {KINDS.map((k) => {
                  const n = k.id === "all" ? orphans.counts.total : orphans.counts[k.id];
                  return (
                    <button key={k.id} type="button" onClick={() => setKind(k.id)}
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${kind === k.id ? "border-accent bg-raised text-ink" : "border-line text-muted hover:text-ink"}`}>
                      {k.label} ({n})
                    </button>
                  );
                })}
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter by name or note..."
                  className="ml-auto rounded-lg border border-line bg-raised px-2.5 py-1 text-xs text-ink outline-none focus:border-accent"
                />
              </div>

              {filtered.length === 0 ? (
                <p className="py-6 text-center text-xs text-muted">No matching dead-code candidates.</p>
              ) : (
                <div className="grid divide-y divide-line rounded-[10px] border border-line bg-raised">
                  {filtered.map((it) => (
                    <button key={it.id} type="button"
                      onClick={() => { close(); void actions.reveal(it.id); }}
                      title={`Reveal ${it.name} on map`}
                      className="group flex items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-surface">
                      <span className="w-44 shrink-0 truncate font-mono text-[13px] font-bold text-ink">{it.name}</span>
                      <span className="shrink-0 rounded border border-line bg-surface px-2 py-0.5 text-[11px] font-medium text-muted">
                        {it.label}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12px] text-muted">{it.note}</span>
                      {it.mayBeDynamic && (
                        <span className="shrink-0 rounded-full border border-warn/40 px-2 py-0.5 text-[11px] font-medium text-warn">
                          Dynamic?
                        </span>
                      )}
                      <span className="inline-flex shrink-0 items-center gap-1 text-[11.5px] font-medium text-muted opacity-70 transition-opacity group-hover:text-ink group-hover:opacity-100">
                        Reveal <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === "audit" && audit && (
            <div className="grid gap-4">
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3" data-testid="audit-kpi-strip">
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Verified Calls</div>
                  <div className="ll-tone mt-0.5 font-mono text-[15px] font-bold"
                    style={{ "--tone": "var(--sx-safe-text, var(--ll-ok))" } as React.CSSProperties}>
                    {audit.summary.verifiedCount}
                  </div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Analytical Events</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">{audit.summary.eventCount}</div>
                </div>
                <div className="rounded-[10px] border border-line bg-raised px-3.5 py-2.5">
                  <div className="text-[11.5px] font-medium text-muted">Total Entries</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold text-ink">
                    {audit.summary.verifiedCount + audit.summary.eventCount}
                  </div>
                </div>
              </div>

              <section className="grid gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Expert-Verified Calls ({audit.verifiedCalls.length})
                </h3>
                {audit.verifiedCalls.length === 0 ? (
                  <p className="rounded-[10px] border border-line bg-raised p-3.5 text-xs text-muted">
                    No expert-verified calls in this database yet.
                  </p>
                ) : (
                  <div className="grid divide-y divide-line rounded-[10px] border border-line bg-raised text-[12px]">
                    {audit.verifiedCalls.map((v, idx) => (
                      <div key={`${v.source}-${v.target}-${idx}`} className="grid gap-1 px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[12.5px] font-semibold text-ink">{v.source} → {v.target}</span>
                          <span className="rounded border border-line bg-surface px-1.5 py-px font-mono text-[11px] text-muted">{v.hint}</span>
                          <span className="ml-auto font-mono text-[11.5px] text-muted" title={v.verifiedAt}>
                            {formatTimestamp(v.verifiedAt)}
                          </span>
                        </div>
                        <p className="text-[12px] text-muted">Verified by <b className="text-ink">{v.expert}</b>: {v.reason}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="grid gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">
                  Recent Analytical Events ({audit.events.length})
                </h3>
                {audit.events.length === 0 ? (
                  <p className="rounded-[10px] border border-line bg-raised p-3.5 text-xs text-muted">
                    No queries or impact runs recorded in this server session yet.
                  </p>
                ) : (
                  <div className="grid divide-y divide-line rounded-[10px] border border-line bg-raised text-[12px]">
                    {audit.events.map((ev) => (
                      <div key={ev.id} className="flex flex-wrap items-center gap-2.5 px-3.5 py-2.5">
                        <span className="w-24 shrink-0 rounded border border-line bg-surface px-1.5 py-0.5 text-center font-mono text-[11px] text-muted">{ev.kind}</span>
                        <span className="font-mono text-[12.5px] font-semibold text-ink">{ev.target}</span>
                        {ev.tier && (
                          <span className="rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">{ev.tier}</span>
                        )}
                        <span className="min-w-0 flex-1 truncate text-[12px] text-muted">{ev.summary}</span>
                        <span className="shrink-0 font-mono text-[11.5px] text-muted" title={ev.timestamp}>
                          {formatTimestamp(ev.timestamp)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
