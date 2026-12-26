import { api } from "../../api/endpoints";
import { useGraph } from "../../store/graph";

const PREFERRED_FIELDS = ["ACCT-ID", "CUST-ACCT-NO"] as const;

/** Resolve a real sample Field from the active graph (preferring ACCT-ID / CUST-ACCT-NO). */
export async function resolveSampleFieldId(): Promise<string | null> {
  const loaded = Object.values(useGraph.getState().view.nodes).filter((n) => n.label === "Field");
  for (const name of PREFERRED_FIELDS) {
    const exact = loaded.find((n) => n.name.toUpperCase() === name);
    if (exact) return exact.id;
  }
  for (const name of PREFERRED_FIELDS) {
    try {
      const hits = await api.search(name, 8);
      const exact = hits.find((h) => h.label === "Field" && h.name.toUpperCase() === name);
      if (exact) return exact.id;
    } catch { /* fall through */ }
  }
  if (loaded[0]) return loaded[0].id;
  for (const q of ["ACCT", "CUST", "A"]) {
    try {
      const hits = await api.search(q, 8);
      const hit = hits.find((h) => h.label === "Field");
      if (hit) return hit.id;
    } catch { /* try next */ }
  }
  return null;
}
