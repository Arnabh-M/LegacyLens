import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "../../../styles/schematic.css";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { Group, Panel, Separator, usePanelRef, type Layout, type PanelImperativeHandle } from "react-resizable-panels";

import { useAsk } from "../../../store/ask";
import { useGraph } from "../../../store/graph";
import { useImpact } from "../../../store/impact";
import { useLens } from "../../../store/lens";
import { PANEL_DEFAULTS, resolveSxTheme, useUiLayout, type PanelId } from "../../../store/uiLayout";
import { sxVars } from "../../../theme/schematic";
import { AnswerDrawer } from "../../ask/AnswerDrawer";
import { GraphLens } from "../../graph/GraphLens";
import { useGraphActions } from "../../graph/useGraphActions";
import { DataFlowExplorer } from "../../dataflow/DataFlowExplorer";
import { useDataFlow } from "../../dataflow/store";
import { LensView } from "../../lenses/LensView";
import { ReportDialog } from "../../report/ExportMenu";
import { OrphansAuditDialog } from "../../audit/OrphansAuditDialog";
import { AnalyzePrDialog } from "../../pr/AnalyzePrDialog";
import { Tour } from "../../tour/Tour";
import { Toaster } from "../../ui/Toaster";
import { ConnectionBanner } from "../ConnectionBanner";
import { ShortcutsDialog } from "../Chrome";
import { useWorkspace, type WorkspaceProps } from "../Workspace";
import { LegendButton, SxAnswerCanvas, SxImpactCanvas, SxLensBar, TourChip } from "./SxCanvas";
import { SxImpactDrawer } from "./SxImpactDrawer";
import { SxInterpretation } from "./SxInterpretation";
import { SxLeftRail } from "./SxLeftRail";
import { SxRightPanel } from "./SxRightPanel";
import { SxTopBar } from "./SxTopBar";

const STRIP = 32; // a collapsed side panel
const NARROW = 1100; // below this the details panel overlays the canvas instead of splitting it
const NO_INSETS = { left: 0, right: 0, top: 0, bottom: 0 };

/**
 * The schematic workspace (VITE_UI_SCHEMATIC): engineering-drawing look, and every region around the
 * canvas resizable and collapsible (GRAPH_UI_PROMPT §8A). Speed rules:
 * - Separators preview while dragging and resize on release only (resizePreviewMode="separator"),
 *   so the canvas is never redrawn mid-drag; then Cytoscape gets one resize (no re-layout, no fit).
 * - Collapsed panels stay mounted (hidden), so reopening is instant and nothing refetches.
 * - Sizes are saved when a drag ends or a panel is toggled, never per pixel.
 */
export default function SxWorkspace({ onSwitchDb, onHome }: WorkspaceProps) {
  const actions = useGraphActions();
  useWorkspace(actions);
  const pick = useUiLayout((s) => s.theme);
  const theme = resolveSxTheme(pick);
  const vars = useMemo(() => sxVars(theme) as CSSProperties, [theme]);
  const collapsed = useUiLayout((s) => s.collapsed);
  const pinned = useUiLayout((s) => s.pinned);
  const layouts = useUiLayout.getState().layouts; // read once: the library owns sizes after mount
  const impact = useImpact((s) => s.params !== null);
  const answer = useAsk((s) => s.answer !== null);
  const lens = useLens((s) => s.lens);
  const selected = useGraph((s) => s.selected);
  const flowOpen = useDataFlow((s) => s.open);
  const narrow = useNarrow();
  const [animating, setAnimating] = useState(false);

  const refs: Record<PanelId, RefObject<PanelImperativeHandle | null>> = {
    rail: usePanelRef(), right: usePanelRef(), drawer: usePanelRef(),
  };
  const drawerKind = impact ? "impact" : answer ? "answer" : null;

  /** Open or close a panel from a button or shortcut: animate once (never during a drag). */
  const setPanel = (id: PanelId, open: boolean) => {
    useUiLayout.getState().setCollapsed(id, !open);
    const p = refs[id].current;
    if (!p) return;
    setAnimating(true);
    if (open && p.isCollapsed()) p.expand();
    if (!open && !p.isCollapsed()) p.collapse();
    window.setTimeout(() => setAnimating(false), 200);
  };
  const toggle = (id: PanelId) => setPanel(id, useUiLayout.getState().collapsed[id]);
  const reset = () => {
    useUiLayout.getState().reset();
    for (const id of ["rail", "right", "drawer"] as const) {
      const p = refs[id].current;
      if (!p) continue;
      if (useUiLayout.getState().collapsed[id]) p.collapse();
      else { p.expand(); p.resize(PANEL_DEFAULTS[id]); }
    }
  };

  // Keep the library's panel state and the store in step on mount (collapsed = remembered).
  useEffect(() => {
    for (const id of ["rail", "right", "drawer"] as const) {
      const p = refs[id].current;
      if (!p) continue;
      if (collapsed[id] && !p.isCollapsed()) p.collapse();
    }
  }, [drawerKind, narrow]); // eslint-disable-line react-hooks/exhaustive-deps

  // Details: open on selection, close when nothing is selected (unless pinned).
  useEffect(() => {
    if (selected) setPanel("right", true);
    else if (!pinned) setPanel("right", false);
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  // Data flow owns the canvas and has its own side column: fold the details panel while it is open
  // (one side panel at a time) and bring it back on the way out. The graph selection is untouched.
  const detailsWasOpen = useRef(false);
  useEffect(() => {
    if (flowOpen) {
      detailsWasOpen.current = !useUiLayout.getState().collapsed.right;
      if (detailsWasOpen.current) setPanel("right", false);
    } else if (detailsWasOpen.current) {
      detailsWasOpen.current = false;
      setPanel("right", true);
    }
  }, [flowOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  // [ ] \ toggle the rail, the details and the drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : document.body;
      if (el.closest("input, textarea, select, [contenteditable=true]") || e.ctrlKey || e.metaKey || e.altKey) return;
      const id = ({ "[": "rail", "]": "right", "\\": "drawer" } as Record<string, PanelId>)[e.key];
      if (!id || (id === "drawer" && !drawerKind)) return;
      e.preventDefault();
      toggle(id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // re-bound each render: it reads the current drawer

  const onPanelResize = (id: PanelId, min: number) => (size: { inPixels: number }) => {
    const shut = size.inPixels <= min + 1;
    if (useUiLayout.getState().collapsed[id] !== shut) useUiLayout.getState().setCollapsed(id, shut);
  };
  const save = (group: string) => (layout: Layout, meta: { isUserInteraction: boolean; requestedLayout?: Layout }) => {
    if (meta.isUserInteraction) useUiLayout.getState().saveLayout(group, meta.requestedLayout ?? layout);
  };

  const canvas = useCanvasResize();
  const sep = (label: string) => <Separator className="sx-sep" aria-label={label} />;
  const strip = (id: PanelId, label: string, axis: "x" | "y") => (
    <button type="button" className="sx-strip" data-axis={axis} onClick={() => setPanel(id, true)} aria-label={`Show ${label}`}>{label}</button>
  );
  const rightPanel = <SxRightPanel actions={actions} onClose={() => setPanel("right", false)} />;

  return (
    <div className={`sx flex h-full flex-col ${animating ? "sx-anim" : ""}`} data-sx-theme={theme} style={vars}>
      <a href="#details" className="sr-only bg-[var(--sx-ink)] px-3 py-2 font-semibold text-[var(--sx-on-fill)] focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70]">
        Skip to the details panel
      </a>
      <SxTopBar actions={actions} onSwitchDb={onSwitchDb} onHome={onHome} onPanel={toggle} onReset={reset} />
      <SxInterpretation />
      <Group orientation="horizontal" id="sx-h" className="min-h-0 flex-1" resizePreviewMode="separator"
        defaultLayout={layouts["sx-h"]} onLayoutChanged={save("sx-h")}>
        <Panel id="rail" panelRef={refs.rail} collapsible collapsedSize={STRIP} minSize={180} maxSize={360} defaultSize={PANEL_DEFAULTS.rail}
          onResize={onPanelResize("rail", STRIP)}>
          <Region shut={collapsed.rail} strip={strip("rail", "Filters & legend", "x")}>
            <SxLeftRail onCollapse={() => setPanel("rail", false)} />
          </Region>
        </Panel>
        {sep("Resize the filters panel")}
        <Panel id="center" minSize={480}>
          <Group orientation="vertical" id={`sx-v-${drawerKind ?? "none"}`} resizePreviewMode="separator"
            defaultLayout={layouts[`sx-v-${drawerKind ?? "none"}`]} onLayoutChanged={save(`sx-v-${drawerKind ?? "none"}`)}>
            <Panel id="canvas" minSize={220}>
              <div className="flex h-full flex-col">
                <SxLensBar />
                <main ref={canvas} className="relative min-h-0 flex-1 overflow-hidden">
                  <GraphLens actions={actions} insets={NO_INSETS} sx={theme} />
                  {impact && <SxImpactCanvas />}
                  {!impact && answer && <SxAnswerCanvas />}
                  {lens !== "graph" && <div className="sx-in-fade absolute inset-0 z-[15]"><LensView lens={lens} box={NO_INSETS} /></div>}
                  {flowOpen && <DataFlowExplorer actions={actions} />}
                  {collapsed.rail && !impact && !answer && lens === "graph" && !flowOpen && <LegendButton />}
                  {!impact && !answer && !flowOpen && <TourChip />}
                  {narrow && !collapsed.right && (
                    <div className="absolute bottom-0 right-0 top-0 z-30 w-[340px] border-l-[1.5px] border-[var(--sx-ink)]">{rightPanel}</div>
                  )}
                  <ConnectionBanner />
                </main>
              </div>
            </Panel>
            {drawerKind && sep("Resize the drawer")}
            {drawerKind && (
              <Panel id="drawer" panelRef={refs.drawer} collapsible collapsedSize={drawerKind === "answer" ? 52 : 36} minSize={120} maxSize="60%"
                defaultSize={drawerKind === "answer" ? 260 : PANEL_DEFAULTS.drawer} onResize={onPanelResize("drawer", drawerKind === "answer" ? 52 : 36)}>
                <div className="h-full border-t-[1.5px] border-[var(--sx-ink)]">
                  {drawerKind === "impact"
                    ? <SxImpactDrawer collapsed={collapsed.drawer} onToggle={() => toggle("drawer")} />
                    : <div className="sx-drawer-host relative h-full"><AnswerDrawer left={0} right={0} height={0} open={!collapsed.drawer} onToggle={() => toggle("drawer")} /></div>}
                </div>
              </Panel>
            )}
          </Group>
        </Panel>
        {!narrow && sep("Resize the details panel")}
        {!narrow && (
          <Panel id="right" panelRef={refs.right} collapsible collapsedSize={STRIP} minSize={280} maxSize={560} defaultSize={PANEL_DEFAULTS.right}
            onResize={onPanelResize("right", STRIP)}>
            <Region shut={collapsed.right} strip={strip("right", "Details", "x")}>{rightPanel}</Region>
          </Panel>
        )}
      </Group>
      <Toaster />
      <ShortcutsDialog />
      <ReportDialog />
      <AnalyzePrDialog />
      <OrphansAuditDialog actions={actions} />
      <Tour actions={actions} />
    </div>
  );
}

/** A panel's content stays mounted while collapsed (hidden), with a labelled strip in its place. */
function Region({ shut, strip, children }: { shut: boolean; strip: ReactNode; children: ReactNode }) {
  return (
    <>
      {shut && strip}
      <div className={shut ? "hidden" : "h-full"}>{children}</div>
    </>
  );
}

function useNarrow(): boolean {
  const [narrow, setNarrow] = useState(() => window.innerWidth < NARROW);
  useEffect(() => {
    const on = () => setNarrow(window.innerWidth < NARROW);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  return narrow;
}

/**
 * After the canvas box changes size (a separator released, a panel toggled), let Cytoscape measure
 * it once. Cytoscape listens for window resizes; it keeps pan, zoom and every position.
 */
function useCanvasResize() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let t = 0;
    let first = true;
    const ro = new ResizeObserver(() => {
      if (first) { first = false; return; }
      window.clearTimeout(t);
      t = window.setTimeout(() => window.dispatchEvent(new Event("resize")), 220);
    });
    ro.observe(el);
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, []);
  return ref;
}
