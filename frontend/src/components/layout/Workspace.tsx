import { lazy, Suspense, useEffect, useRef, useState } from "react";

import { useAsk } from "../../store/ask";
import { useGraph } from "../../store/graph";
import { useImpact } from "../../store/impact";
import { LENS_IDS, useLens } from "../../store/lens";
import { useSession } from "../../store/session";
import { useUi } from "../../store/ui";
import { AnswerDrawer } from "../ask/AnswerDrawer";
import { AnswerLens } from "../ask/AnswerLens";
import { ASK_ID } from "../ask/AskBar";
import { InterpretationCard } from "../ask/InterpretationCard";
import { GraphLens } from "../graph/GraphLens";
import { useGraphActions, type GraphActions } from "../graph/useGraphActions";
import { DRAWER_SHUT, ImpactDrawer, drawerHeight } from "../impact/ImpactDrawer";
import { ImpactLens } from "../impact/ImpactLens";
import { startImpact } from "../impact/start";
import { LensView } from "../lenses/LensView";
import { focusActiveMap } from "../lenses/select";
import { ReportDialog } from "../report/ExportMenu";
import { OrphansAuditDialog } from "../audit/OrphansAuditDialog";
import { AnalyzePrDialog } from "../pr/AnalyzePrDialog";
import { applyHome } from "../role/applyHome";
import { SEARCH_ID } from "../search/SearchBox";
import { Tour } from "../tour/Tour";
import { Toaster } from "../ui/Toaster";
import { useTour } from "../../store/tour";
import { Breadcrumbs } from "./Breadcrumbs";
import { ConnectionBanner } from "./ConnectionBanner";
import { LensTabs, ShortcutsDialog } from "./Chrome";
import { LeftRail } from "./LeftRail";
import { PANEL_WIDTH, SidePanel } from "./SidePanel";
import { TopBar } from "./TopBar";
import { UI_SCHEMATIC } from "../../theme/flags";

// The schematic workspace (VITE_UI_SCHEMATIC) is its own chunk: the classic UI never downloads it.
const SxWorkspace = lazy(() => import("./schematic/SxWorkspace"));

const RAIL = 256;

export interface WorkspaceProps { onSwitchDb: () => void; onHome?: () => void }

export function Workspace(props: WorkspaceProps) {
  if (UI_SCHEMATIC) return <Suspense fallback={null}><SxWorkspace {...props} /></Suspense>;
  return <ClassicWorkspace {...props} />;
}

function ClassicWorkspace({ onSwitchDb, onHome }: WorkspaceProps) {
  const actions = useGraphActions();
  const [railOpen, setRailOpen] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [winH, setWinH] = useState(() => window.innerHeight);
  const [cardH, setCardH] = useState(0);
  const impact = useImpact((s) => s.params !== null);
  const answer = useAsk((s) => s.answer !== null);
  const asking = useAsk((s) => s.status !== "idle");
  const lens = useLens((s) => s.lens);
  const overlay = impact || answer; // a second canvas (impact map or answer map) is showing
  const left = railOpen ? RAIL + 32 : 60;
  const right = PANEL_WIDTH + 32;
  const openH = drawerHeight(winH);
  const drawer = overlay ? (drawerOpen ? openH : DRAWER_SHUT) + 16 : 0;
  const top = asking ? cardH + 16 : 0; // room for the interpretation card

  useEffect(() => {
    const onResize = () => setWinH(window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // The drawers need the width: fold the legend away while one is open, restore it after.
  useEffect(() => {
    if (!overlay) return;
    const was = railOpen;
    setRailOpen(false);
    return () => setRailOpen(was);
  }, [overlay]); // eslint-disable-line react-hooks/exhaustive-deps

  useWorkspace(actions);

  // Another lens needs the height: shut the impact/answer drawer, and restore it on the map.
  const inLens = lens !== "graph";
  useEffect(() => {
    if (!inLens) return;
    const was = drawerOpen;
    setDrawerOpen(false);
    return () => setDrawerOpen(was);
  }, [inLens]); // eslint-disable-line react-hooks/exhaustive-deps


  return (
    <div className="flex h-full flex-col">
      <a href="#details" className="sr-only rounded-lg bg-accent px-3 py-2 font-semibold text-on-accent focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70]">
        Skip to the details panel
      </a>
      <TopBar actions={actions} onSwitchDb={onSwitchDb} onHome={onHome} />
      <Breadcrumbs />
      <main className="relative flex-1 overflow-hidden">
        <GraphLens actions={actions} insets={{ left, right, top: 16 + top, bottom: 72 }} />
        {impact && <ImpactLens insets={{ left, right, top: 48 + top, bottom: drawer + 72 }} />}
        {!impact && answer && <AnswerLens insets={{ left, right, top: 48 + top, bottom: drawer + 72 }} />}
        {lens !== "graph" && <LensView lens={lens} box={{ left, right, top: 16 + top, bottom: drawer + 72 }} />}
        <LeftRail open={railOpen} onToggle={() => setRailOpen(!railOpen)} />
        <SidePanel actions={actions} />
        <ImpactDrawer left={left} right={right} height={drawerOpen ? openH : DRAWER_SHUT} open={drawerOpen}
          onToggle={() => setDrawerOpen(!drawerOpen)} />
        {!impact && (
          <AnswerDrawer left={left} right={right} height={drawerOpen ? openH : DRAWER_SHUT} open={drawerOpen}
            onToggle={() => setDrawerOpen(!drawerOpen)} />
        )}
        {asking && <InterpretationCard left={left} right={right} onHeight={setCardH} />}
        <LensTabs left={left} right={right} bottom={drawer + 16} />
        <ConnectionBanner />
      </main>
      <Toaster />
      <ShortcutsDialog />
      <ReportDialog />
      <AnalyzePrDialog />
      <OrphansAuditDialog actions={actions} />
      <Tour actions={actions} />
    </div>
  );
}

/** What both workspaces do: initial arrival framing, the first-visit tour, lens focus, keyboard shortcuts. */
export function useWorkspace(actions: GraphActions) {
  const lens = useLens((s) => s.lens);
  // Apply the starting home framing only once on mount; switching roles in the top bar
  // updates persona wording/framing without resetting lenses or expanding/opening nodes.
  const roleInit = useRef(false);
  useEffect(() => {
    if (roleInit.current) return;
    roleInit.current = true;
    void applyHome(useSession.getState().role ?? "architect", actions);
  }, [actions]);

  // First visit: offer the 60-second tour (once; the top bar's compass brings it back).
  useEffect(() => { if (!useSession.getState().tourSeen) useTour.getState().open(0); }, []);

  // Back on the map: zoom to whatever was selected in the other lens.
  useEffect(() => {
    const sel = useGraph.getState().selected;
    if (lens === "graph" && sel) focusActiveMap([sel]);
  }, [lens]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : document.body; // window-level events have no element
      if (el.closest("input, textarea, select, [contenteditable=true]") || e.ctrlKey || e.metaKey || e.altKey) return;
      const g = useGraph.getState();
      const ui = useUi.getState();
      const sel = g.selected;
      if (e.key === "/") { e.preventDefault(); document.getElementById(SEARCH_ID)?.focus(); }
      else if (e.key === "Escape") {
        if (ui.shortcutsOpen) ui.setShortcutsOpen(false);
        else if (g.selected) g.select(null);
        else if (useImpact.getState().params) useImpact.getState().exit();
        else useAsk.getState().close();
      }
      else if (e.key.toLowerCase() === "a") { e.preventDefault(); document.getElementById(ASK_ID)?.focus(); }
      else if (e.key === "?") ui.setShortcutsOpen(true);
      else if (e.key >= "1" && e.key <= "5") { const next = LENS_IDS[Number(e.key) - 1]; if (next) useLens.getState().setLens(next); }
      else if (e.key === "Enter" && sel && !el.closest("button, a")) void actions.toggle(sel);
      else if (e.key.toLowerCase() === "c" && sel) void actions.showConnections(sel);
      else if (e.key.toLowerCase() === "i" && sel) void startImpact(sel);
      else if (e.key.toLowerCase() === "f") {
        if (useImpact.getState().params) useImpact.getState().focusOn(sel ? [sel] : []);
        else if (useAsk.getState().answer) useAsk.getState().focusOn(sel ? [sel] : []);
        else g.focusOn(sel ? [sel] : []);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions]);
}
