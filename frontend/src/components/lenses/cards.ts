// Cards lens helpers (pure, unit-tested): which cards, in what order, filtered and grouped.

import type { ChangeTag, ChecklistItem, ComponentCard, NodeLabel, RiskBand } from "../../api/types";
import type { GroupBy } from "../../store/lens";
import { riskOf, TAG_ORDER, type LensResult } from "./result";

export const MAX_CARDS = 150;

/** The result's items, start first, then what must change, then the riskiest (at most 150). */
export function cardIds(r: LensResult): string[] {
  const rank = (id: string) => (r.tags[id] ? TAG_ORDER[r.tags[id].tag] : 9);
  return [...r.nodes]
    .sort((a, b) => Number(b.id === r.startId) - Number(a.id === r.startId)
      || rank(a.id) - rank(b.id) || (riskOf(b) ?? -1) - (riskOf(a) ?? -1) || a.name.localeCompare(b.name))
    .map((n) => n.id)
    .slice(0, MAX_CARDS);
}

export interface CardFilter {
  text: string;
  types: ReadonlySet<NodeLabel>;
  band: RiskBand | "";
  tag: ChangeTag | "";
  tags: Record<string, ChecklistItem>;
}

export function filterCards(cards: ComponentCard[], f: CardFilter): ComponentCard[] {
  const q = f.text.trim().toLowerCase();
  return cards.filter((c) => (f.types.size === 0 || f.types.has(c.label))
    && (!f.band || c.riskBand === f.band)
    && (!f.tag || f.tags[c.id]?.tag === f.tag)
    && (!q || [c.name, c.purpose, c.where ?? "", ...c.sections.flatMap((s) => s.items)].some((x) => x.toLowerCase().includes(q))));
}

const OTHER_AREA = "Shared (no business area)";
const NO_CLUSTER = "Not in a cluster (data, rules, jobs)";

export function groupOf(c: ComponentCard, by: GroupBy): string {
  if (by === "cluster") return c.cluster === null ? NO_CLUSTER : `Cluster ${c.cluster + 1}`;
  if (!c.domain) return OTHER_AREA;
  return c.domain.length > 3 ? c.domain.charAt(0) + c.domain.slice(1).toLowerCase() : c.domain;
}

/** The start's group first, then the others in name order (cluster numbers in number order), the
 * catch-all group last; cards keep their order inside a group. */
export function groupCards(cards: ComponentCard[], by: GroupBy, startId: string | null = null): { name: string; cards: ComponentCard[] }[] {
  const m = new Map<string, ComponentCard[]>();
  for (const c of cards) {
    const g = groupOf(c, by);
    m.set(g, [...(m.get(g) ?? []), c]);
  }
  const start = cards.find((c) => c.id === startId);
  const first = start ? groupOf(start, by) : null;
  const rank = (g: string) => (g === first ? 0 : g === OTHER_AREA || g === NO_CLUSTER ? 2 : 1);
  return [...m.entries()]
    .sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b, undefined, { numeric: true }))
    .map(([name, cs]) => ({ name, cards: cs }));
}
