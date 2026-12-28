import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/ibm-plex-sans/latin-600.css";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "@fontsource/ibm-plex-mono/latin-500.css";
import "@fontsource/ibm-plex-mono/latin-600.css";
import "../../../styles/schematic.css";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Group, Panel, Separator, usePanelRef, type Layout, type PanelImperativeHandle } from "react-resizable-panels";

import { useAsk } from "../../../store/ask";
import { useGraph } from "../../../store/graph";
import { useImpact } from "../../../store/impact";
import { useLens } from "../../../store/lens";
import { useSession } from "../../../store/session";
import { displayName } from "../../../theme/labels";
import { PANEL_DEFAULTS, resolveSxTheme, useUiLayout, type PanelId } from "../../../store/uiLayout";
import { sxVars } from "../../../theme/schematic";
import { AnswerDrawer } from "../../ask/AnswerDrawer";
import { GraphLens } from "../../graph/GraphLens";
import { useGraphActions } from "../../graph/useGraphActions";
import { LensView } from "../../lenses/LensView";
import { ReportDialog } from "../../report/ExportMenu";
import { OrphansAuditDialog } from "../../audit/OrphansAuditDialog";
import { AnalyzePrDialog } from "../../pr/AnalyzePrDialog";
import { Tour } from "../../tour/Tour";
import { Toaster } from "../../ui/Toaster";
import { ConnectionBanner } from "../ConnectionBanner";
import { ShortcutsDialog } from "../Chrome";
import { useWorkspace, type WorkspaceProps } from "../Workspace";
import { DetailsPill, FiltersPill, QuickStartBar, SxAnswerCanvas, SxImpactCanvas, SxLensBar } from "./SxCanvas";
import { SxImpactDrawer } from "./SxImpactDrawer";
import { SxInterpretation } from "./SxInterpretation";
import { SxLeftRail } from "./SxLeftRail";
import { SxRightPanel } from "./SxRightPanel";
import { SxTopBar } from "./SxTopBar";

const NARROW = 1100; // below this the details panel overlays the canvas instead of splitting it
const NO_INSETS = { left: 0, right: 0, top: 0, bottom: 0 };

/**
 * The schematic workspace (VITE_UI_SCHEMATIC): engineering-drawing look, and every region around the
 * canvas resizable and collapsible. Speed rules:
 * - Separators preview while dragging and resize on release only (resizePreviewMode="separator"),
 *   so the canvas is never redrawn mid-drag; then Cytoscape gets one resize (no re-layout, no fit).
 * - Empty side panels collapse completely to 0px (no 32px strip, no resize handle).
 * - Sizes are saved when a drag ends or a panel is toggled, never per pixel.
 */
export default function SxWorkspace({ onSwitchDb, onHome }: WorkspaceProps) {
  const actions = useGraphActions();
  useWorkspace(actions);
  const pick = useUiLayout((s) => s.theme);
  const theme = resolveSxTheme(pick);
  const vars = useMemo(() => sxVars(theme) as CSSProperties, [theme]);
  const collapsed = useUiLayout((s) => s.collapsed);
  const layouts = useUiLayout.getState().layouts; // read once: the library owns sizes after mount
  const impact = useImpact((s) => s.params !== null);
  const impactKey = useImpact((s) => s.params?.startId ?? null);
  const impactNodes = useImpact((s) => s.nodes);
  const answer = useAsk((s) => s.answer !== null);
  const answerNodes = useAsk((s) => s.map.nodes);
  const lens = useLens((s) => s.lens);
  const selected = useGraph((s) => s.selected);
  const viewNodes = useGraph((s) => s.view.nodes);
  const role = useSession((s) => s.role) ?? "architect";
  const narrow = useNarrow();
  const [animating, setAnimating] = useState(false);
  const [quickDismissed, setQuickDismissed] = useState(false);

  const refs: Record<PanelId, RefObject<PanelImperativeHandle | null>> = {
    rail: usePanelRef(), right: usePanelRef(), drawer: usePanelRef(),
  };
  const drawerKind = impact ? "impact" : answer ? "answer" : null;
  // Left rail filters apply to Graph, Impact Graph, and Answer Graph; hidden on non-graph lenses.
  const railAutoHidden = lens !== "graph";
  const railShut = railAutoHidden || collapsed.rail;
  const rightShut = !selected || collapsed.right;
  const selectedNode = selected ? (viewNodes[selected] ?? impactNodes[selected] ?? answerNodes[selected]) : undefined;
  const selectedName = selectedNode ? displayName(selectedNode.label, selectedNode.name, role) : selected ?? "";

  const railAutoHiddenRef = useRef(railAutoHidden);
  railAutoHiddenRef.current = railAutoHidden;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  /** Open or close a panel imperatively: animate once (never during a drag). */
  const syncHandle = (id: PanelId, open: boolean) => {
    const p = refs[id].current;
    if (!p) return;
    setAnimating(true);
    if (open) {
      if (p.isCollapsed()) p.expand();
      if (p.getSize().inPixels < PANEL_DEFAULTS[id] * 0.5) p.resize(PANEL_DEFAULTS[id]);
    } else if (!p.isCollapsed()) {
      p.collapse();
    }
    window.setTimeout(() => setAnimating(false), 200);
  };

  const setPanel = (id: PanelId, open: boolean) => {
    useUiLayout.getState().setCollapsed(id, !open);
    syncHandle(id, open);
  };
  const expandImpactDrawer = () => {
    useUiLayout.getState().setCollapsed("drawer", false);
    const p = refs.drawer.current;
    if (!p) return;
    setAnimating(true);
    if (p.isCollapsed()) p.expand();
    const targetH = Math.min(Math.round(window.innerHeight * 0.62), Math.max(320, Math.round(window.innerHeight * 0.42)));
    if (p.getSize().inPixels < targetH - 12) p.resize(targetH);
    window.setTimeout(() => setAnimating(false), 200);
  };

  const toggle = (id: PanelId) => {
    if (id === "rail" && railAutoHidden) return;
    if (id === "right" && !selected) return;
    setPanel(id, useUiLayout.getState().collapsed[id]);
  };
  const reset = () => {
    useUiLayout.getState().reset();
    for (const id of ["rail", "right", "drawer"] as const) {
      const p = refs[id].current;
      if (!p) continue;
      const shouldShut = id === "rail" ? railAutoHidden || useUiLayout.getState().collapsed.rail
        : id === "right" ? !selected || useUiLayout.getState().collapsed.right
          : drawerKind === "impact";
      if (shouldShut) p.collapse();
      else { p.expand(); p.resize(PANEL_DEFAULTS[id]); }
    }
  };

  // Keep the library's panel state and the store in step on mount / context switches.
  useEffect(() => {
    syncHandle("rail", !railShut);
  }, [railShut]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    syncHandle("right", !rightShut);
  }, [rightShut, narrow]); // eslint-disable-line react-hooks/exhaustive-deps

  // Details: open when a node is selected, collapse to 0px when cleared.
  useEffect(() => {
    setPanel("right", Boolean(selected));
  }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  // Impact and Ask open with the left rail collapsed by default for maximum canvas width.
  useEffect(() => {
    if (drawerKind) setPanel("rail", false);
    if (drawerKind === "impact") setPanel("drawer", false);
    else if (drawerKind === "answer") setPanel("drawer", true);
  }, [drawerKind, impactKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // [ ] \ toggle the rail (on base Graph), details (when selected), and the drawer.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof Element ? e.target : document.body;
      if (el.closest("input, textarea, select, [contenteditable=true]") || e.ctrlKey || e.metaKey || e.altKey) return;
      const id = ({ "[": "rail", "]": "right", "\\": "drawer" } as Record<string, PanelId>)[e.key];
      if (!id || (id === "drawer" && !drawerKind) || (id === "rail" && railAutoHidden) || (id === "right" && !selected)) return;
      e.preventDefault();
      toggle(id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }); // re-bound each render: it reads the current context

  const onPanelResize = (id: PanelId, min: number) => (size: { inPixels: number }) => {
    if (id === "rail" && railAutoHiddenRef.current) return;
    if (id === "right" && !selectedRef.current) return;
    const shut = size.inPixels <= min + 1;
    if (useUiLayout.getState().collapsed[id] !== shut) useUiLayout.getState().setCollapsed(id, shut);
  };
  const save = (group: string) => (layout: Layout, meta: { isUserInteraction: boolean; requestedLayout?: Layout }) => {
    if (meta.isUserInteraction) useUiLayout.getState().saveLayout(group, meta.requestedLayout ?? layout);
  };

  const canvas = useCanvasResize();
  const rightPanel = (
    <SxRightPanel
      actions={actions}
      onCollapse={() => setPanel("right", false)}
      onClose={() => { useGraph.getState().select(null); setPanel("right", false); }}
    />
  );
  const detailsPillPos = lens === "graph" && (impact || answer)
    ? "right-14 top-3"
    : lens === "lineage"
      ? "right-3 top-14"
      : "right-3 top-3";
  const showQuickStart = !quickDismissed && lens === "graph" && !selected && !impact && !answer;
  const graphInsets = useMemo(
    () => (showQuickStart ? { left: 0, right: 0, top: 0, bottom: 72 } : NO_INSETS),
    [showQuickStart],
  );

  return (
    <div className={`sx flex h-full flex-col ${animating ? "sx-anim" : ""}`} data-sx-theme={theme} style={vars}>
      <a href="#details" className="sr-only bg-[var(--sx-ink)] px-3 py-2 font-semibold text-[var(--sx-on-fill)] focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70]">
        Skip to the details panel
      </a>
      <SxTopBar actions={actions} onSwitchDb={onSwitchDb} onHome={onHome} onPanel={toggle} onReset={reset} />
      <SxInterpretation />
      <Group orientation="horizontal" id="sx-h" className="min-h-0 flex-1" resizePreviewMode="separator"
        defaultLayout={layouts["sx-h"]} onLayoutChanged={save("sx-h")}>
        <Panel id="rail" panelRef={refs.rail} collapsible collapsedSize={0} minSize={180} maxSize={360} defaultSize={PANEL_DEFAULTS.rail}
          onResize={onPanelResize("rail", 0)}>
          <div className={railShut ? "hidden" : "h-full"}>
            <SxLeftRail onCollapse={() => setPanel("rail", false)} />
          </div>
        </Panel>
        <Separator className={railShut ? "hidden" : "sx-sep"} disabled={railShut} aria-label="Resize the filters panel" />
        <Panel id="center" minSize={480}>
          <Group orientation="vertical" id={`sx-v-${drawerKind ?? "none"}`} resizePreviewMode="separator"
            defaultLayout={layouts[`sx-v-${drawerKind ?? "none"}`]} onLayoutChanged={save(`sx-v-${drawerKind ?? "none"}`)}>
            <Panel id="canvas" minSize={220}>
              <div className="flex h-full flex-col">
                <SxLensBar />
                <main ref={canvas} className="relative min-h-0 flex-1 overflow-hidden">
                  <GraphLens actions={actions} insets={graphInsets} sx={theme} />
                  {impact && <SxImpactCanvas />}
                  {!impact && answer && <SxAnswerCanvas />}
                  {lens !== "graph" && <div className="sx-in-fade absolute inset-0 z-[15]"><LensView lens={lens} box={NO_INSETS} /></div>}
                  {railShut && !railAutoHidden && <FiltersPill onOpen={() => setPanel("rail", true)} />}
                  {selected && collapsed.right && (
                    <DetailsPill name={selectedName} className={detailsPillPos} onOpen={() => setPanel("right", true)} />
                  )}
                  {showQuickStart && (
                    <QuickStartBar onDismiss={() => setQuickDismissed(true)} />
                  )}
                  {narrow && selected && !collapsed.right && (
                    <div className="absolute bottom-0 right-0 top-0 z-30 w-[340px] border-l border-[var(--sx-hairline)]">{rightPanel}</div>
                  )}
                  <ConnectionBanner />
                </main>
              </div>
            </Panel>
            {drawerKind && <Separator className="sx-sep" aria-label="Resize the drawer" />}
            {drawerKind && (
              <Panel id="drawer" panelRef={refs.drawer} collapsible collapsedSize={52}
                minSize={drawerKind === "answer" ? 120 : 200} maxSize="65%"
                defaultSize={drawerKind === "answer" ? 260 : 320}
                onResize={onPanelResize("drawer", 52)}>
                <div className="h-full border-t border-[var(--sx-hairline)]">
                  {drawerKind === "impact"
                    ? <SxImpactDrawer collapsed={collapsed.drawer} onToggle={() => toggle("drawer")} onExpand={expandImpactDrawer} />
                    : <div className="sx-drawer-host relative h-full"><AnswerDrawer left={0} right={0} height={0} open={!collapsed.drawer} onToggle={() => toggle("drawer")} /></div>}
                </div>
              </Panel>
            )}
          </Group>
        </Panel>
        {!narrow && <Separator className={rightShut ? "hidden" : "sx-sep"} disabled={rightShut} aria-label="Resize the details panel" />}
        {!narrow && (
          <Panel id="right" panelRef={refs.right} collapsible collapsedSize={0} minSize={280} maxSize={560} defaultSize={PANEL_DEFAULTS.right}
            onResize={onPanelResize("right", 0)}>
            <div className={rightShut ? "hidden" : "h-full"}>{rightPanel}</div>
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
