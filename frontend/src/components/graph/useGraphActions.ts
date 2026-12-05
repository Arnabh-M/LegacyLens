import { useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";

import { errorText } from "../../api/client";
import { api, qk } from "../../api/endpoints";
import type { GraphNode, NodeLabel } from "../../api/types";
import { useGraph } from "../../store/graph";
import { useUi } from "../../store/ui";
import { addNear, collapse as collapseView, expandInto, isCompound, overviewView } from "./model";

/** Labels that have something inside them to open (backend CHILDREN map). */
export const EXPANDABLE: ReadonlySet<NodeLabel> = new Set<NodeLabel>(
  ["System", "Domain", "Module", "Program", "Paragraph", "Copybook", "Table"]);

const EXPAND_LIMIT = 80;
let edgeSeq = 0;

/** Bubbles on a wide ellipse: deterministic, readable, and leaves room to open each one. */
function ringPositions(nodes: GraphNode[]) {
  const n = nodes.length;
  return Object.fromEntries(nodes.map((g, i) => {
    const t = (i / n) * 2 * Math.PI - Math.PI / 2;
    return [g.id, { x: Math.round(Math.cos(t) * 330), y: Math.round(Math.sin(t) * 230) }];
  }));
}

export function useGraphActions() {
  const qc = useQueryClient();

  return useMemo(() => {
    const g = () => useGraph.getState();
    const ui = () => useUi.getState();
    const node = (id: string) => qc.fetchQuery({ queryKey: qk.node(id), queryFn: () => api.node(id) });

    async function refreshEdges() {
      const seq = ++edgeSeq;
      const ids = Object.keys(g().view.nodes);
      if (!ids.length) return;
      const p = await api.edges(ids.slice(0, 400));
      if (seq !== edgeSeq) return; // a newer refresh is on its way
      let view = g().view;
      // "?" targets of unresolved calls come along with their callers, and leave with them.
      const wanted = new Set(p.nodes.map((n) => n.id));
      const stale = Object.values(view.nodes).filter((n) => n.label === "Unknown" && !wanted.has(n.id));
      if (stale.length) {
        view = { ...view, nodes: { ...view.nodes } };
        for (const s of stale) delete view.nodes[s.id];
      }
      const items = p.nodes.flatMap((n) => {
        const anchor = p.edges.find((e) => e.target === n.id && view.nodes[e.source])?.source;
        return anchor ? [{ node: n, anchor }] : [];
      });
      if (items.length) view = addNear(view, items).view;
      g().setView(view);
      g().setEdges(p.edges);
    }

    async function run<T>(busy: string, fn: () => Promise<T>): Promise<T | undefined> {
      ui().setBusy(busy);
      try {
        return await fn();
      } catch (err) {
        ui().toast(errorText(err), "error");
        return undefined;
      } finally {
        ui().setBusy(null);
      }
    }

    async function loadOverview() {
      await run("Loading the business areas…", async () => {
        const p = await qc.fetchQuery({ queryKey: qk.overview, queryFn: api.overview });
        const saved = g().layout.top;
        const pos = p.nodes.every((n) => saved[n.id]) ? saved : ringPositions(p.nodes);
        g().setView(overviewView(p.nodes, pos));
        g().setOverviewEdges(p.edges);
        g().setEdges([]);
        g().select(null);
        g().focusOn([]);
        g().remember({ top: { ...saved, ...pos } });
      });
    }

    async function expand(id: string, quiet = false) {
      const n = g().view.nodes[id];
      if (!n) return;
      if (!EXPANDABLE.has(n.label)) {
        if (!quiet) ui().toast(`${n.name} has nothing inside to open. Try "Show connections" instead.`);
        return;
      }
      await run(`Opening ${n.name}…`, async () => {
        const p = await qc.fetchQuery({
          queryKey: qk.expand(id, EXPAND_LIMIT, 0), queryFn: () => api.expand(id, EXPAND_LIMIT, 0),
        });
        if (!p.nodes.length) { ui().toast(`There is nothing inside ${n.name}.`); return; }
        const offsets = { ...g().layout.offsets };
        const r = expandInto(g().view, id, p.nodes, p.totalAvailable, offsets);
        g().setView(r.view);
        g().remember({ offsets });
        if (r.collapsed.length)
          ui().toast(`Closed ${r.collapsed.join(", ")} to keep the map readable (at most 150 on screen).`, "warn");
        if (r.shown < p.totalAvailable)
          ui().toast(`Showing ${r.shown} of ${p.totalAvailable} inside ${n.name}. Use search to jump to the rest.`, "warn");
        g().focusOn([id]);
        await refreshEdges();
      });
    }

    /** Open several items at once (the architect's home opens every business area): fetched
     * together, placed one by one with the same no-reshuffle rules, links refreshed once. */
    async function expandMany(ids: string[]) {
      const todo = ids.filter((id) => g().view.nodes[id] && !isCompound(g().view, id));
      if (!todo.length) return;
      await run("Opening the business areas…", async () => {
        // Three at a time, and each one on its own: a slow area doesn't hold back the others.
        const got: (Awaited<ReturnType<typeof api.expand>> | null)[] = [];
        for (let i = 0; i < todo.length; i += 3) {
          const batch = await Promise.allSettled(todo.slice(i, i + 3).map((id) => qc.fetchQuery({
            queryKey: qk.expand(id, EXPAND_LIMIT, 0), queryFn: () => api.expand(id, EXPAND_LIMIT, 0),
          })));
          got.push(...batch.map((b) => (b.status === "fulfilled" ? b.value : null)));
        }
        const offsets = { ...g().layout.offsets };
        let view = g().view;
        todo.forEach((id, i) => { const p = got[i]; if (p) view = expandInto(view, id, p.nodes, p.totalAvailable, offsets).view; });
        g().setView(view);
        g().remember({ offsets });
        g().focusOn([]);
        const failed = todo.filter((_, i) => !got[i]).map((id) => view.nodes[id]?.name ?? id);
        if (failed.length) ui().toast(`Couldn't open ${failed.join(", ")} just now. Double-click to try again.`, "warn");
        await refreshEdges();
      });
    }

    async function collapse(id: string) {
      const offsets = { ...g().layout.offsets };
      g().setView(collapseView(g().view, id, offsets));
      g().remember({ offsets });
      const sel = g().selected;
      if (sel && !g().view.nodes[sel]) g().select(id);
      await run("Updating links…", refreshEdges);
    }

    async function toggle(id: string) {
      return isCompound(g().view, id) ? collapse(id) : expand(id);
    }

    async function showConnections(id: string) {
      const n = g().view.nodes[id];
      if (!n) return;
      await run(`Finding what ${n.name} connects to…`, async () => {
        const p = await api.neighbors(id, 60);
        const r = addNear(g().view, p.nodes.map((node) => ({ node, anchor: id })));
        g().setView(r.view);
        const missing = p.totalAvailable - p.nodes.length;
        ui().toast(r.added
          ? `Added ${r.added} connection${r.added === 1 ? "" : "s"} of ${n.name}${missing > 0 ? ` (${missing} more not shown)` : ""}.`
          : `Everything ${n.name} connects to is already on the map.`);
        g().focusOn([id, ...p.nodes.map((x) => x.id)]);
        await refreshEdges();
      });
    }

    /** Make a node visible in context (open its area and group), then select it. */
    async function reveal(id: string) {
      if (!Object.keys(g().view.nodes).length) await loadOverview();
      if (!g().view.nodes[id]) {
        await run("Finding it on the map…", async () => {
          const d = await node(id);
          const p = d.node.props;
          const s = (k: string) => (typeof p[k] === "string" ? (p[k] as string) : "");
          let chain: string[] = [];
          if (d.node.label === "Module") chain = [`Domain:${s("domain")}`];
          if (d.node.label === "Program") chain = [`Domain:${s("domain")}`, `Module:${s("module")}`];
          if (d.node.label === "Paragraph") {
            const prog = (await node(`Program:${s("program")}`)).node.props;
            chain = [`Domain:${String(prog.domain)}`, `Module:${String(prog.module)}`, `Program:${s("program")}`];
          }
          for (const c of chain) if (g().view.nodes[c] && !isCompound(g().view, c)) await expand(c, true);
          if (!g().view.nodes[id]) { // not part of the business-area tree: float it beside the map
            const anchor = Object.values(g().view.nodes).find((n) => n.parent === null)?.id;
            if (anchor) g().setView(addNear(g().view, [{ node: d.node, anchor }]).view);
            await refreshEdges();
          }
        });
      }
      if (g().view.nodes[id]) {
        g().select(id);
        g().focusOn([id]);
      }
    }

    /** Put a node from a list (e.g. a neighbour) on the map next to `anchor`, then select it. */
    async function place(item: GraphNode, anchor: string | null) {
      if (!g().view.nodes[item.id]) {
        const a = anchor && g().view.nodes[anchor] ? anchor : null;
        if (!a) return reveal(item.id);
        g().setView(addNear(g().view, [{ node: item, anchor: a }]).view);
        await run("Updating links…", refreshEdges);
      }
      g().select(item.id);
      g().focusOn([item.id, ...(anchor ? [anchor] : [])]);
    }

    /** Put nodes on the map beside `anchor` without selecting them (evidence chips: the
     * explanation being read stays in the side panel). */
    async function bring(ids: string[], anchor: string | null) {
      const missing = ids.filter((id) => !g().view.nodes[id]).slice(0, 12);
      const a = anchor && g().view.nodes[anchor] ? anchor : null;
      if (!missing.length || !a) return;
      const details = await Promise.all(missing.map((id) => node(id).catch(() => null)));
      const items = details.filter((d) => d !== null).map((d) => ({ node: d.node, anchor: a }));
      if (!items.length) return;
      g().setView(addNear(g().view, items).view);
      await refreshEdges();
    }

    async function resetMap() {
      g().remember({ top: {}, offsets: {} });
      qc.removeQueries({ queryKey: qk.overview });
      await loadOverview();
    }

    return { loadOverview, expand, expandMany, collapse, toggle, showConnections, reveal, place, bring, resetMap, refreshEdges };
  }, [qc]);
}

export type GraphActions = ReturnType<typeof useGraphActions>;
