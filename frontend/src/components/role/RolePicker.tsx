import { ArrowRight, BarChart3, Code2, Compass, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { useSession } from "../../store/session";
import type { Role } from "../../theme/labels";
import { Button } from "../ui/Button";
import { Logo } from "../ui/Logo";
import { Tech } from "../ui/TypeBadge";
import { HOME } from "./home";

export const ROLES: { id: Role; title: string; icon: LucideIcon; text: string; tags: string[]; wording: string }[] = [
  { id: "business", title: "Business analyst", icon: BarChart3,
    text: "Which business rules and processes live where, and what a change would affect.",
    tags: ["Business areas", "Rules", "Scheduled jobs"], wording: "Plain names first, technical terms as tags" },
  { id: "architect", title: "Architect", icon: Compass,
    text: "How program groups depend on each other, where the coupling is, and the riskiest hotspots.",
    tags: ["DEPENDS_ON", "Risk score", "Louvain clusters"], wording: "Plain names first, every technical detail one glance away" },
  { id: "developer", title: "Developer", icon: Code2,
    text: "Exact COBOL names: paragraphs, CALL chains, copybook fields with their PIC clauses, DB2 columns.",
    tags: ["PIC 9(10)", "CALL graph", "Properties"], wording: "Exact COBOL and DB2 terms first" },
];

export function RolePicker({ onDone }: { onDone: () => void }) {
  const current = useSession((s) => s.role);
  const setRole = useSession((s) => s.setRole);
  const [pick, setPick] = useState<Role>(current ?? "architect");
  const chosen = ROLES.find((r) => r.id === pick)!;

  return (
    <main className="ll-backdrop min-h-full overflow-auto px-8 py-8">
      <Logo size={34} />
      <div className="mx-auto mt-16 max-w-5xl text-center">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">Step 2 of 2</p>
        <h1 className="mt-2 text-[34px] font-bold tracking-[-0.02em]">How will you use LegacyLens today?</h1>
        <p className="mt-2 text-[15px] text-muted">
          This sets your starting view and how technical the wording is. You can switch any time from the top bar.
        </p>
        <div role="radiogroup" aria-label="Role" className="mt-12 grid grid-cols-1 gap-5 text-left md:grid-cols-3">
          {ROLES.map((r) => {
            const on = r.id === pick;
            const Icon = r.icon;
            return (
              <button key={r.id} type="button" role="radio" aria-checked={on} onClick={() => setPick(r.id)}
                onDoubleClick={() => { setRole(r.id); onDone(); }}
                className={`ll-panel flex flex-col items-start justify-start p-6 text-left transition ${on ? "border-2 border-accent shadow-[0_0_0_6px_color-mix(in_srgb,var(--ll-accent)_16%,transparent)]" : "hover:border-line-strong"}`}>
                <span className={`flex h-11 w-11 items-center justify-center rounded-xl border border-line bg-raised ${on ? "text-accent-text" : "text-muted"}`}>
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="mt-4 block text-lg font-bold">{r.title}</span>
                <span className="mt-1.5 block leading-relaxed text-muted">{r.text}</span>
                <span className="mt-4 flex flex-wrap gap-1.5">{r.tags.map((t) => <Tech key={t}>{t}</Tech>)}</span>
                <span className="mt-4 block border-t border-line pt-3 text-[13px] text-muted"><span className="font-semibold text-ink">Starts on: </span>{HOME[r.id].start}.</span>
              </button>
            );
          })}
        </div>
        <p className="mt-6 text-sm text-muted">Wording: {chosen.wording}.</p>
        <Button tone="primary" size="lg" className="mt-6 min-w-60" onClick={() => { setRole(pick); onDone(); }}>
          Continue as {chosen.title} <ArrowRight className="h-4 w-4" />
        </Button>
      </div>
    </main>
  );
}
