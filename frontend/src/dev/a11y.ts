// Dev-only accessibility audit (D-072): open the app with `?a11y` and axe-core checks the page
// every time you press Alt+Shift+A (plain A is the Ask shortcut), printing what it finds to the
// console. Never in the production bundle (main.tsx imports it only when import.meta.env.DEV).

export interface Finding { id: string; impact: string; help: string; nodes: string[] }

/** Pure (unit-tested): one line per problem, worst first, so the console stays readable. */
export function summarise(violations: { id: string; impact?: string | null; help: string; nodes: { target: unknown[] }[] }[]): Finding[] {
  const rank: Record<string, number> = { critical: 0, serious: 1, moderate: 2, minor: 3 };
  return violations
    .map((v) => ({ id: v.id, impact: v.impact ?? "minor", help: v.help, nodes: v.nodes.slice(0, 5).map((n) => n.target.join(" ")) }))
    .sort((a, b) => (rank[a.impact] ?? 4) - (rank[b.impact] ?? 4));
}

export async function startAudit(): Promise<void> {
  const { default: axe } = await import("axe-core");
  const run = async () => {
    const res = await axe.run(document, { resultTypes: ["violations"] });
    const found = summarise(res.violations);
    document.documentElement.dataset.a11y = JSON.stringify(found); // for automated checks
    console.info(`[a11y] ${found.length} rule(s) violated ${JSON.stringify(found)}`);
  };
  window.addEventListener("keydown", (e) => { if (e.altKey && e.shiftKey && e.code === "KeyA") void run(); });
  console.info("[a11y] axe-core ready: press Alt+Shift+A to audit this screen");
}
