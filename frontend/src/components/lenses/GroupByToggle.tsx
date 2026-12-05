import { useLens, type GroupBy } from "../../store/lens";
import { Term } from "../ui/Term";

const OPTIONS: { id: GroupBy; label: string; title: string }[] = [
  { id: "area", label: "Business area", title: "Group by business area (domain)" },
  { id: "cluster", label: "Cluster", title: "Group by cluster: programs that call each other a lot (Louvain community)" },
];

/** Group by business area or by cluster (shared by the Matrix and Cards lenses, D-062). */
export function GroupByToggle() {
  const groupBy = useLens((s) => s.groupBy);
  const setGroupBy = useLens((s) => s.setGroupBy);
  return (
    <div className="flex items-center gap-1.5 text-xs">
      <span className="text-muted">Group by</span>
      <div role="radiogroup" aria-label="Group by" className="flex rounded-full border border-line p-0.5">
        {OPTIONS.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={groupBy === o.id} title={o.title} onClick={() => setGroupBy(o.id)}
            className={`rounded-full px-2.5 py-0.5 ${groupBy === o.id ? "bg-raised font-semibold text-ink" : "text-muted hover:text-ink"}`}>
            {o.label}
          </button>
        ))}
      </div>
      <Term k="Community" />
    </div>
  );
}
