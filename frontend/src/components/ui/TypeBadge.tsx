import type { NodeLabel } from "../../api/types";
import { useSession } from "../../store/session";
import { LABELS, namesFor } from "../../theme/labels";

/** Icon + the role's leading name, with the other name as a small mono tag. */
export function TypeBadge({ label, showSecondary = true }: { label: NodeLabel; showSecondary?: boolean }) {
  const role = useSession((s) => s.role) ?? "architect";
  const theme = useSession((s) => s.theme);
  const m = LABELS[label];
  const Icon = m.icon;
  const { primary, secondary } = namesFor(label, role);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex h-6 items-center gap-1.5 rounded-full border border-line bg-raised px-2 text-xs font-medium"
        style={{ color: m.color[theme] }}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        <span className="text-ink">{primary}</span>
      </span>
      {showSecondary && secondary && <Tech>{secondary}</Tech>}
    </span>
  );
}

export function Tech({ children }: { children: React.ReactNode }) {
  return (
    <span className="rounded-[5px] border border-line px-1.5 py-px font-mono text-[10.5px] text-muted">{children}</span>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded-[5px] border border-line bg-raised px-1.5 font-mono text-[11px] text-muted">{children}</kbd>
  );
}
