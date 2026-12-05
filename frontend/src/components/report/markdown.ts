// Small Markdown writers for the reports (pure). The file must read well as plain text too, so
// escaping is minimal: code names go in backticks (`CUST_MASTER`), and free text from the graph
// goes through `esc`, which only stops it breaking a table row or turning into HTML.

/** Text for a table cell or a list line: no pipes, no line breaks, no HTML. */
export function esc(v: unknown): string {
  const s = v === null || v === undefined ? "" : String(v);
  return s.replace(/\|/g, "\\|").replace(/</g, "&lt;").replace(/\r?\n/g, " ");
}

/** Inline code: backticks inside are replaced, so the span can't be closed early. */
export const code = (v: unknown) => `\`${String(v ?? "").replace(/`/g, "'").replace(/\r?\n/g, " ")}\``;

export function table(head: string[], rows: string[][], align: ("l" | "r")[] = []): string {
  if (!rows.length) return "";
  const sep = head.map((_, i) => (align[i] === "r" ? "---:" : "---"));
  return [head, sep, ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");
}

export const heading = (level: number, text: string) => `${"#".repeat(level)} ${text}`;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Join blocks with one blank line between them, skipping empty ones. */
export const blocks = (...parts: (string | false | null | undefined)[]) =>
  `${parts.filter((p): p is string => !!p && p.trim() !== "").join("\n\n")}\n`;

/** A file name that is safe on Windows, macOS and Linux. */
export function fileName(...parts: string[]): string {
  return `${parts.join("-").replace(/[^A-Za-z0-9._-]+/g, "_").replace(/_+/g, "_").slice(0, 120)}.md`;
}

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const stamp = (d: Date) => `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
