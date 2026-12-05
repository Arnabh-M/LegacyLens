import type { EvidenceRef, Explanation, Role, Wording } from "../../api/types";
import { homeOf } from "../role/home";

/** The chip's tooltip: what it is, where it comes from, how sure we are. */
export function chipTitle(ev: EvidenceRef): string {
  if (ev.kind === "node") return `${ev.label} ${ev.name}`;
  const parts = [`${ev.label} ${ev.name}`];
  if (ev.evidence) parts.push(ev.evidence);
  if (ev.confidence && ev.confidence !== "certain") parts.push(ev.confidence);
  return parts.join(" · ");
}

/** Developers read the technical wording first; everyone else the business wording (D-024). */
export const defaultWording = (role: Role | null): Wording => homeOf(role).wording;

/** The footer line: who wrote it and how well it is grounded. */
export function sourceLine(x: Explanation): string {
  if (x.source === "rules") return x.note ?? "Written from the graph by rules.";
  const removed = x.dropped ? ` · ${x.dropped} unsupported sentence${x.dropped === 1 ? "" : "s"} removed` : "";
  return `AI-written (${x.model ?? "LLM"}), grounded in ${x.groundedIn} of ${x.contextSize} graph items${removed}.`;
}

/** Safety-check notes that changed the query (shown differently from plain passes). */
export const isRewrite = (check: string) => /added|capped|lowered|wrapped/i.test(check);
