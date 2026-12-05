// The answer export (D-064): the question, what ran (with the exact Cypher), the answer and its
// items. Pure and unit-tested. Exporting the query is the point: anyone can re-run it in Neo4j.

import type { AskAnswer, AskResponse } from "../../api/types";
import { displayName, namesFor, type Role } from "../../theme/labels";
import { paramLines } from "../ask/cypher";
import { honesty } from "../impact/summary";
import { blocks, code, esc, heading, stamp, table } from "./markdown";

export interface AnswerReportInput {
  question: string;
  card: AskResponse | null;
  answer: AskAnswer;
  role: Role;
  at: Date;
  database?: string | null;
}

function source(card: AskResponse | null): string {
  if (!card) return "a vetted template";
  if (card.source === "llm") return `a query written by AI (${card.model ?? "LLM"}), checked by the validator before it ran`;
  return `the vetted template “${card.title ?? card.intent}”${card.routedBy === "ai" ? `, picked by AI (${card.model ?? "LLM"})` : ""}`;
}

export function answerReport(i: AnswerReportInput): string {
  const a = i.answer;
  const h = honesty(a.edges);
  const rows = a.rows.map((r) => [code(displayName(r.label, r.name, i.role)), esc(namesFor(r.label, i.role).primary),
    r.hop ? String(r.hop) : "", esc(r.note), r.riskScore !== null ? String(r.riskScore) : ""]);
  const params = paramLines(a.params);
  return blocks(
    heading(1, `Answer: ${i.question || a.title}`),
    [
      `- **Generated:** ${stamp(i.at)} by LegacyLens from the live Neo4j graph${i.database ? ` (database ${code(i.database)})` : ""}`,
      `- **Answered by:** ${source(i.card)}`,
      a.interpretation && `- **What ran:** ${esc(a.interpretation)}`,
    ].filter(Boolean).join("\n"),
    heading(2, "Answer"),
    esc(a.answerSummary),
    a.truncated && `> Only the first ${a.rows.length} results are listed.`,
    h.total ? `**Confidence:** ${h.pct}% of the ${h.total} links behind this answer are certain (${h.certain} certain, ${h.inferred} inferred, ${h.unresolved} unresolved).` : null,
    rows.length ? heading(2, `Results (${rows.length})`) : null,
    table(["Name", "Type", "Hop", "Note", "Risk"], rows, ["l", "l", "r", "l", "r"]),
    heading(2, "The query"),
    "Read-only Cypher; values are parameters. Paste it into Neo4j Browser to check the answer.",
    `\`\`\`cypher\n${a.cypher.trim()}\n\`\`\``,
    params.length ? `Parameters:\n\n${params.map((l) => `- ${code(l)}`).join("\n")}` : null,
    a.followUps.length ? heading(2, "Questions to ask next") : null,
    a.followUps.length ? a.followUps.map((q) => `- ${esc(q)}`).join("\n") : null,
  );
}
