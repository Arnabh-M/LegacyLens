import { ChevronDown, ClipboardList, Compass, GitPullRequest, Keyboard, Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useSession } from "../../store/session";
import { useTour } from "../../store/tour";
import { useUi } from "../../store/ui";
import { AskBar } from "../ask/AskBar";
import type { GraphActions } from "../graph/useGraphActions";
import { HOME } from "../role/home";
import { ROLES } from "../role/RolePicker";
import { SearchBox } from "../search/SearchBox";
import { useAuditDialog } from "../audit/audit";
import { usePrDialog } from "../pr/pr";
import { Logo } from "../ui/Logo";

export function TopBar({ actions, onSwitchDb, onHome }: { actions: GraphActions; onSwitchDb: () => void; onHome?: () => void }) {
  const theme = useSession((s) => s.theme);
  const setTheme = useSession((s) => s.setTheme);
  const setShortcuts = useUi((s) => s.setShortcutsOpen);
  return (
    <header className="relative z-30 flex h-[60px] shrink-0 items-center gap-2.5 border-b border-line bg-surface px-4">
      <h1 className="sr-only">LegacyLens: explore the legacy system</h1>
      <div className="shrink-0">
        {onHome ? (
          <button
            type="button"
            onClick={onHome}
            aria-label="Return to LegacyLens landing page"
            title="Back to Landing Page"
            className="rounded-lg text-left transition hover:opacity-85"
          >
            <Logo size={30} />
          </button>
        ) : (
          <Logo size={30} />
        )}
      </div>
      <div className="flex min-w-0 flex-1 items-center gap-2 overflow-visible">
        <SearchBox actions={actions} />
        <AskBar />
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        <div className="flex shrink-0 items-center divide-x divide-line overflow-hidden rounded-full border border-line bg-raised">
          <button type="button" onClick={() => usePrDialog.getState().setOpen(true)}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-xs font-medium text-ink hover:bg-surface">
            <GitPullRequest className="h-3.5 w-3.5 shrink-0" aria-hidden /> Analyze PR
          </button>
          <button type="button" onClick={() => useAuditDialog.getState().openTo("orphans")}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap px-3 text-xs font-medium text-ink hover:bg-surface">
            <ClipboardList className="h-3.5 w-3.5 shrink-0" aria-hidden /> Junk &amp; Audit
          </button>
        </div>
        <RoleMenu />
        <IconButton label="Take the 60-second tour" onClick={() => useTour.getState().open(1)}><Compass className="h-4 w-4" /></IconButton>
        <IconButton label="Keyboard shortcuts (?)" onClick={() => setShortcuts(true)}><Keyboard className="h-4 w-4" /></IconButton>
        <IconButton label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
          {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </IconButton>
        <ConnectionChip onSwitchDb={onSwitchDb} />
      </div>
    </header>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-line bg-raised text-muted hover:text-ink">
      {children}
    </button>
  );
}

function useMenu() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, []);
  return { open, setOpen, ref };
}

function RoleMenu() {
  const role = useSession((s) => s.role) ?? "architect";
  const setRole = useSession((s) => s.setRole);
  const { open, setOpen, ref } = useMenu();
  const cur = ROLES.find((r) => r.id === role)!;
  const Icon = cur.icon;
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-raised px-3 text-[13px] font-medium hover:border-line-strong">
        <Icon className="h-3.5 w-3.5 shrink-0 text-accent-text" aria-hidden /> {cur.title} <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted" />
      </button>
      {open && (
        <div role="menu" className="ll-panel ll-enter absolute right-0 top-10 w-72 p-1.5">
          {ROLES.map((r) => {
            const I = r.icon;
            return (
              <button key={r.id} type="button" role="menuitemradio" aria-checked={r.id === role}
                onClick={() => { setRole(r.id); setOpen(false); }}
                className={`flex w-full gap-2.5 rounded-lg p-2.5 text-left hover:bg-raised ${r.id === role ? "bg-raised" : ""}`}>
                <I className={`mt-0.5 h-4 w-4 shrink-0 ${r.id === role ? "text-accent-text" : "text-muted"}`} aria-hidden />
                <span>
                  <span className="block text-[13px] font-semibold">{r.title}</span>
                  <span className="block text-xs text-muted">{r.wording}</span>
                  <span className="mt-0.5 block text-xs text-muted">Starts on: {HOME[r.id].start}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ConnectionChip({ onSwitchDb }: { onSwitchDb: () => void }) {
  const conn = useSession((s) => s.connection);
  const { open, setOpen, ref } = useMenu();
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex h-8 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border border-line bg-raised px-3 text-[13px] hover:border-line-strong">
        <span className="h-2 w-2 shrink-0 rounded-full bg-ok" aria-hidden />
        <span className="font-mono text-[12px]">{conn?.database ?? "neo4j"}</span>
        <span className="sr-only">connected</span>
      </button>
      {open && conn && (
        <div role="menu" className="ll-panel ll-enter absolute right-0 top-10 w-64 p-3 text-[13px]">
          <p className="font-semibold">Connected</p>
          <p className="mt-1 text-muted">
            {conn.schema.nodeCount.toLocaleString("en-US")} nodes · {conn.schema.relationshipCount.toLocaleString("en-US")} relationships
          </p>
          <button type="button" role="menuitem" onClick={onSwitchDb}
            className="mt-3 w-full rounded-lg border border-line px-3 py-1.5 text-left hover:bg-raised">
            Switch database…
          </button>
        </div>
      )}
    </div>
  );
}
