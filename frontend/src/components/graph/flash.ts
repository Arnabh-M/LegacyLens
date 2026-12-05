import type { Core } from "cytoscape";

import { FLASH_MS } from "../../store/flash";

/** Make these nodes (and the links between them) glow for a moment. Returns a cleanup. */
export function flashIn(cy: Core, ids: string[]): () => void {
  let els = cy.collection();
  for (const id of ids) els = els.union(cy.getElementById(id));
  els = els.union(els.edgesWith(els));
  els.addClass("flash");
  const t = setTimeout(() => els.removeClass("flash"), FLASH_MS);
  return () => { clearTimeout(t); els.removeClass("flash"); };
}
