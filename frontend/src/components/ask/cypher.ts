// Pure (no DOM, unit-tested): split Cypher into tokens for the read-only Cypher panel.

export type TokenKind = "keyword" | "param" | "string" | "comment" | "label" | "text";
export interface Token { text: string; kind: TokenKind }

const KEYWORDS = new Set([
  "MATCH", "OPTIONAL", "WHERE", "RETURN", "WITH", "CALL", "UNION", "ALL", "ORDER", "BY", "LIMIT",
  "AS", "AND", "OR", "NOT", "IN", "CASE", "WHEN", "THEN", "ELSE", "END", "DISTINCT", "UNWIND",
  "EXISTS", "COLLECT", "COUNT", "DESC", "ASC", "IS", "NULL", "TRUE", "FALSE", "SKIP", "YIELD",
  "ALLSHORTESTPATHS", "SHORTESTPATH",
]);

// comment | string | $param | :Label (after ( or [ or |) | word | anything else
const PATTERN = /(\/\/[^\n]*)|('(?:[^'\\]|\\.)*')|(\$[A-Za-z_]\w*)|(:[A-Z][A-Za-z_]*(?:\|[A-Z][A-Za-z_]*)*)|([A-Za-z_]\w*)|([\s\S])/g;

export function tokenize(cypher: string): Token[] {
  const out: Token[] = [];
  const push = (text: string, kind: TokenKind) => {
    const last = out[out.length - 1];
    if (last && last.kind === kind && kind === "text") last.text += text;
    else out.push({ text, kind });
  };
  for (const m of cypher.matchAll(PATTERN)) {
    const [whole, comment, str, param, label, word] = m;
    if (comment) push(comment, "comment");
    else if (str) push(str, "string");
    else if (param) push(param, "param");
    else if (label) push(label, "label");
    else if (word) push(word, KEYWORDS.has(word.toUpperCase()) ? "keyword" : "text");
    else push(whole, "text");
  }
  return out;
}

/** The parameters as Cypher would see them, for display under the query. Internal keys (_ms) are left out. */
export function paramLines(params: Record<string, unknown>): string[] {
  return Object.entries(params)
    .filter(([k, v]) => !k.startsWith("_") && v !== null && v !== "")
    .map(([k, v]) => `$${k} = ${JSON.stringify(v)}`);
}
