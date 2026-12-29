import { Check, ChevronDown, ClipboardList, GitPullRequest, Moon, Settings, Sun } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { useAsk } from "../../../store/ask";
import { useImpact } from "../../../store/impact";
import { useLens } from "../../../store/lens";
import { useSession } from "../../../store/session";
import { useTour } from "../../../store/tour";
import { useUi } from "../../../store/ui";
import { resolveSxTheme, useUiLayout, type PanelId } from "../../../store/uiLayout";
import { AskBar } from "../../ask/AskBar";
import type { GraphActions } from "../../graph/useGraphActions";
import { ROLES } from "../../role/RolePicker";
import { SearchBox } from "../../search/SearchBox";
import { formatDatasetLabel, shortDatasetLabel } from "../../ui/DatasetBadge";
import { LogoMark } from "../../ui/Logo";
import { QueryTime } from "../ConnectionBanner";
import { useAuditDialog } from "../../audit/audit";
import { usePrDialog } from "../../pr/pr";
import { devMode } from "./dev";

/** Calm 5-zone top bar: Logo+Status · Unified Command · Quiet Actions · Persona · Settings. */
export function SxTopBar({ actions, onSwitchDb, onHome, onPanel, onReset }: {
  actions: GraphActions; onSwitchDb: () => void; onHome?: () => void;
  onPanel: (id: PanelId) => void; onReset: () => void;
}) {
  return (
    <header className="relative z-40 flex h-14 shrink-0 items-center gap-3 border-b border-[var(--sx-line-subtle)] bg-[var(--sx-surface)] px-4">
      <h1 className="sr-only">LegacyLens: explore the legacy system</h1>

      {/* 1. Left: Logo + minimal green live status */}
      <div className="flex shrink-0 items-center gap-3">
        <Wordmark onHome={onHome} />
        <Status onSwitchDb={onSwitchDb} />
        {devMode() && <span className="hidden shrink-0 whitespace-nowrap 2xl:inline"><QueryTime /></span>}
      </div>

      {/* 2. Center: Unified Ask + Quick-Find command bar */}
      <div className="flex min-w-0 flex-1 justify-center overflow-visible">
        <div className="flex h-9 w-full max-w-[460px] min-w-0 items-center gap-1 rounded-lg border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-1.5 transition-colors focus-within:border-[var(--sx-brand)]">
          <AskBar variant="unified" />
          <span className="h-4 w-px shrink-0 bg-[var(--sx-hairline)]" aria-hidden />
          <SearchBox actions={actions} variant="unified" />
        </div>
      </div>

      {/* 3–5. Right: Quiet actions, persona dropdown, single settings menu */}
      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-[var(--sx-ink-muted)] hover:bg-[var(--sx-surface-alt)] hover:text-[var(--sx-ink)]"
          title="Analyze PR diff (dry-run)"
          onClick={() => usePrDialog.getState().setOpen(true)}
        >
          <GitPullRequest className="h-3.5 w-3.5 shrink-0" aria-hidden /> Analyze PR
        </button>
        <button
          type="button"
          className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-xs font-medium text-[var(--sx-ink-muted)] hover:bg-[var(--sx-surface-alt)] hover:text-[var(--sx-ink)]"
          title="Junk Finder & Compliance Audit Log"
          onClick={() => useAuditDialog.getState().openTo("orphans")}
        >
          <ClipboardList className="h-3.5 w-3.5 shrink-0" aria-hidden /> Audit
        </button>
        <span className="mx-0.5 h-4 w-px bg-[var(--sx-hairline)]" aria-hidden />
        <RoleMenu />
        <SettingsMenu onPanel={onPanel} onSwitchDb={onSwitchDb} onHome={onHome} onReset={onReset} />
      </div>
    </header>
  );
}

function Wordmark({ onHome }: { onHome?: () => void }) {
  const mark = (
    <span className="flex items-center gap-2">
      <LogoMark size={26} />
      <span className="text-[16px] tracking-[-0.01em] text-[var(--sx-ink)]"><b className="font-bold">Legacy</b>Lens</span>
    </span>
  );
  return onHome
    ? <button type="button" onClick={onHome} aria-label="Return to LegacyLens landing page" title="Back to Landing Page" className="rounded-md px-1 py-0.5 hover:bg-[var(--sx-surface-alt)]">{mark}</button>
    : mark;
}

function RoleMenu() {
  const role = useSession((s) => s.role) ?? "architect";
  const setRole = useSession((s) => s.setRole);
  const { open, setOpen, ref } = useMenu();
  const cur = ROLES.find((r) => r.id === role)!;
  const Icon = cur.icon;
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        title={`Persona: ${cur.title} (${cur.wording})`}
        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-2.5 text-xs font-medium text-[var(--sx-ink)] hover:border-[var(--sx-ink-muted)]"
      >
        <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--sx-ink-muted)]" aria-hidden />
        <span>{cur.id === "business" ? "Business" : cur.title}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--sx-ink-muted)]" aria-hidden />
      </button>
      {open && (
        <div role="menu" aria-label="Persona" className="sx-menu right-0 top-10 w-64">
          <p className="sx-label px-2 pb-1 pt-1.5">Viewpoint</p>
          {ROLES.map((r) => {
            const RIcon = r.icon;
            const active = r.id === role;
            return (
              <button
                key={r.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => { setRole(r.id); setOpen(false); }}
                className={active ? "bg-[var(--sx-surface-alt)]" : undefined}
              >
                <RIcon className={`h-3.5 w-3.5 shrink-0 ${active ? "text-[var(--sx-brand-text)]" : "text-[var(--sx-ink-muted)]"}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-[var(--sx-ink)]">{r.id === "business" ? "Business" : r.title}</span>
                  <span className="block truncate text-[11px] text-[var(--sx-ink-muted)]">{r.wording}</span>
                </span>
                {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--sx-brand-text)]" aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Status({ onSwitchDb }: { onSwitchDb: () => void }) {
  const conn = useSession((s) => s.connection);
  const { open, setOpen, ref } = useMenu();
  if (!conn) return null;
  const stats = `${conn.schema.nodeCount.toLocaleString("en-US")} nodes · ${conn.schema.relationshipCount.toLocaleString("en-US")} relationships`;
  const fullLabel = formatDatasetLabel(conn.schema.dataset, conn.schema.datasetLabel) ?? conn.database;
  const label = shortDatasetLabel(conn.schema.dataset, conn.schema.datasetLabel) ?? conn.database;
  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        title={`${fullLabel} (${conn.database}) · Connected · ${stats}`}
        className="sx-mono flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--sx-hairline)] bg-[var(--sx-surface-alt)] px-2.5 text-[11px] text-[var(--sx-ink-muted)] hover:border-[var(--sx-ink-muted)] hover:text-[var(--sx-ink)]">
        <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-[var(--sx-safe-text)]" aria-hidden />
        <span className="max-w-none">{label}</span>
        <span className="sr-only">, connected ({stats})</span>
      </button>
      {open && (
        <div role="menu" className="sx-menu left-0 top-9 w-64">
          <p className="px-2 py-1.5 text-[12px] text-[var(--sx-ink-muted)]">
            Connected to <b className="text-[var(--sx-ink)]">{conn.database}</b> · {stats}
          </p>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onSwitchDb(); }}>Switch database…</button>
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

const SHORTCUT_REF: [string, string][] = [
  ["Search", "/"],
  ["Ask AI", "⌘K / A"],
  ["Lenses", "1–5"],
  ["Filters / Details", "[ / ]"],
  ["Toggle drawer", "\\"],
  ["Show impact", "I"],
  ["Fit view", "F"],
];

function SettingsMenu({ onPanel, onSwitchDb, onHome, onReset }: {
  onPanel: (id: PanelId) => void; onSwitchDb: () => void; onHome?: () => void; onReset: () => void;
}) {
  const pick = useUiLayout((s) => s.theme);
  const setTheme = useUiLayout((s) => s.setTheme);
  const theme = resolveSxTheme(pick);
  const collapsed = useUiLayout((s) => s.collapsed);
  const folded = useUiLayout((s) => s.interpFolded);
  const showHints = useUiLayout((s) => s.showShortcutHints);
  const setShowHints = useUiLayout((s) => s.setShowShortcutHints);
  const lens = useLens((s) => s.lens);
  const impact = useImpact((s) => s.params !== null);
  const answer = useAsk((s) => s.answer !== null);
  const drawerOpen = impact || answer;
  const railBlocked = lens !== "graph";
  const { open, setOpen, ref } = useMenu();

  const item = (label: string, on: boolean, act: () => void, key?: string, disabled?: boolean) => (
    <button key={label} type="button" role="menuitemcheckbox" aria-checked={on} disabled={disabled} onClick={act}
      className={disabled ? "opacity-45" : undefined}>
      <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-sm border border-[var(--sx-ink-muted)]" aria-hidden>
        {on && !disabled && <span className="h-2 w-2 rounded-[1px] bg-[var(--sx-brand)]" />}
      </span>
      <span className="flex-1">{label}</span>
      {showHints && key && <kbd className="sx-mono text-[11px] text-[var(--sx-ink-muted)]">{key}</kbd>}
    </button>
  );

  return (
    <div ref={ref} className="relative shrink-0">
      <button type="button" className="sx-icon-btn shrink-0" aria-haspopup="menu" aria-expanded={open}
        aria-label="Workspace settings" title="Theme, panels, accessibility & shortcuts" onClick={() => setOpen(!open)}>
        <Settings className="h-4 w-4" />
      </button>
      {open && (
        <div role="menu" aria-label="Workspace settings" className="sx-menu right-0 top-10 max-h-[80vh] w-72 overflow-y-auto">
          <button type="button" role="menuitem" onClick={() => { setTheme(theme === "dark" ? "light" : "dark"); }}>
            {theme === "dark" ? <Sun className="h-3.5 w-3.5 text-[var(--sx-ink-muted)]" aria-hidden /> : <Moon className="h-3.5 w-3.5 text-[var(--sx-ink-muted)]" aria-hidden />}
            <span className="flex-1">Switch to {theme === "dark" ? "light" : "dark"} theme</span>
          </button>
          <div className="my-1 border-t border-[var(--sx-hairline)]" />
          <p className="sx-label px-2 pb-1 pt-1">Panels</p>
          {PANELS.map((pnl) => {
            const disabled = (pnl.id === "rail" && railBlocked) || (pnl.id === "drawer" && !drawerOpen);
            return item(pnl.label, !collapsed[pnl.id], () => onPanel(pnl.id), pnl.key, disabled);
          })}
          {item("Question strip, full", !folded, () => useUiLayout.getState().setInterpFolded(!folded))}
          <div className="my-1 border-t border-[var(--sx-hairline)]" />
          <p className="sx-label px-2 pb-1 pt-1">Accessibility</p>
          {item("Show keyboard shortcut hints", showHints, () => setShowHints(!showHints))}
          <div className="mx-2 my-1 rounded-md border border-[var(--sx-line-subtle)] bg-[var(--sx-surface-alt)] px-2.5 py-2" role="presentation">
            <p className="mb-1.5 text-[11px] font-semibold text-[var(--sx-ink)]">Keyboard shortcuts</p>
            <dl className="grid gap-1 text-[11.5px]">
              {SHORTCUT_REF.map(([what, keys]) => (
                <div key={what} className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--sx-ink-muted)]">{what}</dt>
                  <dd className="sx-mono shrink-0 text-[11px] text-[var(--sx-ink)]">{keys}</dd>
                </div>
              ))}
            </dl>
          </div>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); useUi.getState().setShortcutsOpen(true); }}>
            All keyboard shortcuts…
          </button>
          <div className="my-1 border-t border-[var(--sx-hairline)]" />
          <button type="button" role="menuitem" onClick={() => { setOpen(false); useTour.getState().open(1); }}>Take the 60-second tour</button>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onReset(); }}>Reset layout</button>
          <button type="button" role="menuitem" onClick={() => { setOpen(false); onSwitchDb(); }}>Switch database…</button>
          {onHome && <button type="button" role="menuitem" onClick={() => { setOpen(false); onHome(); }}>Back to landing page</button>}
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
