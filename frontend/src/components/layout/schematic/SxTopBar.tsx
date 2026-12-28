import { ClipboardList, GitPullRequest, Moon, MoreHorizontal, PanelsTopLeft, Sun } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useSession } from "../../../store/session";
import { useTour } from "../../../store/tour";
import { useUi } from "../../../store/ui";
import { resolveSxTheme, useUiLayout, type PanelId } from "../../../store/uiLayout";
import { AskBar } from "../../ask/AskBar";
import type { GraphActions } from "../../graph/useGraphActions";
import { ROLES } from "../../role/RolePicker";
import { SearchBox } from "../../search/SearchBox";
import { LogoMark } from "../../ui/Logo";
import { QueryTime } from "../ConnectionBanner";
import { useAuditDialog } from "../../audit/audit";
import { usePrDialog } from "../../pr/pr";
import { devMode } from "./dev";

/** The schematic top bar (GRAPH_UI_PROMPT §8): mark, search + ask, role, status, theme, Panels, ⋯. */
export function SxTopBar({ actions, onSwitchDb, onHome, onPanel, onReset }: {
  actions: GraphActions; onSwitchDb: () => void; onHome?: () => void;
  onPanel: (id: PanelId) => void; onReset: () => void;
}) {
  const pick = useUiLayout((s) => s.theme);
  const setTheme = useUiLayout((s) => s.setTheme);
  const theme = resolveSxTheme(pick);
  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-2 border-b-2 border-[var(--sx-brand)] bg-[var(--sx-surface)] px-3 2xl:gap-3.5 2xl:px-4">
      <h1 className="sr-only">LegacyLens: explore the legacy system</h1>
      <div className="shrink-0"><Wordmark onHome={onHome} /></div>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-visible [&_[data-tour=ask]]:block 2xl:gap-3">
        <SearchBox actions={actions} />
        <AskBar />
      </div>
      <RoleSeg />
      <div className="flex shrink-0 items-center divide-x divide-[var(--sx-hairline)] border border-[var(--sx-hairline)] bg-[var(--sx-surface)]">
        <button type="button" className="sx-icon-btn !w-auto shrink-0 gap-1.5 whitespace-nowrap border-0 px-2.5 text-xs font-medium"
          title="Analyze PR diff (dry-run)" onClick={() => usePrDialog.getState().setOpen(true)}>
          <GitPullRequest className="h-3.5 w-3.5 shrink-0" aria-hidden /> Analyze PR
        </button>
        <button type="button" className="sx-icon-btn !w-auto shrink-0 gap-1.5 whitespace-nowrap border-0 px-2.5 text-xs font-medium"
          title="Junk Finder & Compliance Audit Log" onClick={() => useAuditDialog.getState().openTo("orphans")}>
          <ClipboardList className="h-3.5 w-3.5 shrink-0" aria-hidden /> Junk &amp; Audit
        </button>
      </div>
      <Status onSwitchDb={onSwitchDb} />
      {devMode() && <span className="hidden shrink-0 whitespace-nowrap 2xl:inline"><QueryTime /></span>}
      <button type="button" className="sx-icon-btn shrink-0" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`} title="Theme"
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
        {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
      </button>
      <PanelsMenu onPanel={onPanel} onReset={onReset} />
      <MoreMenu onSwitchDb={onSwitchDb} onHome={onHome} onReset={onReset} />
    </header>
  );
}

function Wordmark({ onHome }: { onHome?: () => void }) {
  const mark = (
    <span className="flex items-center gap-2">
      <LogoMark size={28} />
      <span className="sx-brand text-[17px] tracking-[-0.01em]"><b className="font-bold">Legacy</b>Lens</span>
    </span>
  );
  return onHome
    ? <button type="button" onClick={onHome} aria-label="Return to LegacyLens landing page" title="Back to Landing Page">{mark}</button>
    : mark;
}

function RoleSeg() {
  const role = useSession((s) => s.role) ?? "architect";
  const setRole = useSession((s) => s.setRole);
  return (
    <div role="radiogroup" aria-label="Role" className="sx-seg shrink-0" data-brand>
      {ROLES.map((r) => (
        <button key={r.id} type="button" role="radio" aria-checked={r.id === role} title={r.wording}
          className="shrink-0 whitespace-nowrap" onClick={() => setRole(r.id)}>
          {r.id === "business" ? "Business" : r.title}
        </button>
      ))}
    </div>
  );
}

function Status({ onSwitchDb }: { onSwitchDb: () => void }) {
  const conn = useSession((s) => s.connection);
  const { open, setOpen, ref } = useMenu();
  if (!conn) return null;
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        className="sx-mono flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[11px] text-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]">
        <span className="inline-block h-2 w-2 shrink-0 bg-[var(--sx-ink)]" aria-hidden />
        <span>{conn.database}</span>
        <span className="hidden 2xl:inline">· {conn.schema.nodeCount.toLocaleString("en-US")} nodes</span>
        <span className="sr-only">, connected</span>
      </button>
      {open && (
        <div role="menu" className="sx-menu right-0 top-8 w-64">
          <p className="px-2 py-1.5 text-[12px] text-[var(--sx-ink-muted)]">
            Connected · {conn.schema.nodeCount.toLocaleString("en-US")} nodes · {conn.schema.relationshipCount.toLocaleString("en-US")} relationships
          </p>
          <button type="button" role="menuitem" onClick={onSwitchDb}>Switch database…</button>
        </div>
      )}
    </div>
  );
}

const PANELS: { id: PanelId; label: string; key: string }[] = [
  { id: "rail", label: "Filters & legend", key: "[" },
  { id: "right", label: "Details", key: "]" },
  { id: "drawer", label: "Bottom drawer", key: "\\" },
];

function PanelsMenu({ onPanel, onReset }: { onPanel: (id: PanelId) => void; onReset: () => void }) {
  const collapsed = useUiLayout((s) => s.collapsed);
  const folded = useUiLayout((s) => s.interpFolded);
  const titleBlock = useUiLayout((s) => s.titleBlock);
  const { open, setOpen, ref } = useMenu();
  const item = (label: string, on: boolean, act: () => void, key?: string) => (
    <button type="button" role="menuitemcheckbox" aria-checked={on} onClick={act}>
      <span className="inline-flex h-3.5 w-3.5 items-center justify-center border border-[var(--sx-ink)]" aria-hidden>
        {on && <span className="h-2 w-2 bg-[var(--sx-ink)]" />}
      </span>
      <span className="flex-1">{label}</span>
      {key && <kbd className="sx-mono text-[10.5px] text-[var(--sx-ink-muted)]">{key}</kbd>}
    </button>
  );
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" className="sx-icon-btn shrink-0" aria-haspopup="menu" aria-expanded={open} aria-label="Panels" title="Panels" onClick={() => setOpen(!open)}>
        <PanelsTopLeft className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" aria-label="Panels" className="sx-menu right-0 top-9 w-64">
          <p className="sx-label px-2 pb-1 pt-1.5">Show panels</p>
          {PANELS.map((pnl) => item(pnl.label, !collapsed[pnl.id], () => onPanel(pnl.id), pnl.key))}
          {item("Question strip, full", !folded, () => useUiLayout.getState().setInterpFolded(!folded))}
          {item("Title block", titleBlock, () => useUiLayout.getState().setTitleBlock(!titleBlock))}
          <div className="my-1 border-t border-[var(--sx-hairline)]" />
          <button type="button" role="menuitem" onClick={() => { onReset(); setOpen(false); }}>Reset layout</button>
        </div>
      )}
    </div>
  );
}

function MoreMenu({ onSwitchDb, onHome, onReset }: { onSwitchDb: () => void; onHome?: () => void; onReset: () => void }) {
  const { open, setOpen, ref } = useMenu();
  const run = (f: () => void) => () => { setOpen(false); f(); };
  const items: [string, () => void][] = [
    ["Take the 60-second tour", () => useTour.getState().open(1)],
    ["Keyboard shortcuts (?)", () => useUi.getState().setShortcutsOpen(true)],
    ["Reset layout", onReset],
    ["Switch database…", onSwitchDb],
    ...(onHome ? [["Back to the landing page", onHome] as [string, () => void]] : []),
  ];
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" className="sx-icon-btn shrink-0" aria-haspopup="menu" aria-expanded={open} aria-label="More" title="More" onClick={() => setOpen(!open)}>
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" aria-label="More" className="sx-menu right-0 top-9 w-60">
          {items.map(([label, act]) => <button key={label} type="button" role="menuitem" onClick={run(act)}>{label}</button>)}
        </div>
      )}
    </div>
  );
}

export function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  return { open, setOpen, ref };
}

export function Label({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`sx-label ${className}`}>{children}</p>;
}
