import { Check, ChevronDown, Copy, Download, FileDown, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useUi } from "../../store/ui";
import { useFocusTrap } from "../ui/useFocusTrap";
import { Button } from "../ui/Button";
import { download, useReport, type ExportItem } from "./exports";

/** "Export" in a drawer header: pick a report, read it in the preview, then download or copy. */
export function ExportMenu({ items, disabled, why }: { items: ExportItem[]; disabled?: boolean; why?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const show = useReport((s) => s.show);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button size="sm" tone="ghost" disabled={disabled} title={disabled ? why : "Export as Markdown"} aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(!open)}>
        <FileDown className="h-4 w-4" /> <span className="hidden xl:inline">Export</span> <ChevronDown className="h-3.5 w-3.5" />
      </Button>
      {open && (
        <div role="menu" className="ll-panel ll-enter absolute right-0 top-10 z-40 w-72 p-1.5">
          {items.map((it) => (
            <button key={it.id} type="button" role="menuitem" className="flex w-full flex-col rounded-lg p-2.5 text-left hover:bg-raised"
              onClick={() => {
                setOpen(false);
                ref.current?.querySelector<HTMLElement>("button")?.focus(); // where focus returns after the preview
                const r = it.build();
                if (r) show(r); else useUi.getState().toast("Nothing to export yet.", "warn");
              }}>
              <span className="text-[13px] font-semibold">{it.label} <span className="font-normal text-muted">(.md)</span></span>
              <span className="text-xs text-muted">{it.hint}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The preview: the Markdown exactly as it will be saved, with Download and Copy. */
export function ReportDialog() {
  const report = useReport((s) => s.report);
  const show = useReport((s) => s.show);
  const [copied, setCopied] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box, report !== null);
  useEffect(() => setCopied(false), [report]);
  useEffect(() => {
    if (!report) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); show(null); } };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [report, show]);
  if (!report) return null;
  const lines = report.text.split("\n").length;
  const copy = async () => {
    try { await navigator.clipboard.writeText(report.text); setCopied(true); }
    catch { useUi.getState().toast("The browser blocked the clipboard. Select the text and copy it instead.", "warn"); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/60 p-6" onClick={() => show(null)}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="report-title" className="ll-panel ll-enter flex max-h-full w-[860px] max-w-full flex-col"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <FileDown className="h-4 w-4 text-accent-text" aria-hidden />
          <h2 id="report-title" className="shrink-0 whitespace-nowrap font-bold">{report.title}</h2>
          <span className="min-w-0 truncate font-mono text-xs text-muted">{report.file} · {lines} lines</span>
          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            <Button size="sm" onClick={() => void copy()}>{copied ? <Check className="h-4 w-4 text-ok" /> : <Copy className="h-4 w-4" />} {copied ? "Copied" : "Copy"}</Button>
            <Button size="sm" tone="primary" autoFocus onClick={() => download(report)}><Download className="h-4 w-4" /> Download .md</Button>
            <Button size="sm" tone="ghost" aria-label="Close" onClick={() => show(null)}><X className="h-4 w-4" /></Button>
          </div>
        </div>
        <pre aria-label="Report preview" tabIndex={0} className="min-h-0 flex-1 overflow-auto whitespace-pre-wrap px-5 py-4 font-mono text-[12.5px] leading-relaxed">{report.text}</pre>
      </div>
    </div>
  );
}
