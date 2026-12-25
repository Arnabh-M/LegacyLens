// Pure helpers for the COBOL source viewer (Item 4).

export interface SourceLine {
  no: number;
  text: string;
  highlighted: boolean;
}

/** Split `source` into 1-indexed lines starting at `snippetStartLine ?? 1`, marking any lines
 * inside `startLine..endLine` as highlighted. */
export function buildSourceLines(
  source: string,
  snippetStartLine?: number | null,
  startLine?: number | null,
  endLine?: number | null,
): SourceLine[] {
  const base = snippetStartLine && snippetStartLine >= 1 ? snippetStartLine : 1;
  const hiStart = startLine && startLine >= 1 ? startLine : null;
  const hiEnd = hiStart ? (endLine && endLine >= hiStart ? endLine : hiStart) : null;
  return source.split(/\r?\n/).map((text, idx) => {
    const no = base + idx;
    const highlighted = hiStart !== null && hiEnd !== null && no >= hiStart && no <= hiEnd;
    return { no, text, highlighted };
  });
}

/** Format the line range label, e.g. "lines 25–30" or "line 2". */
export function lineRangeLabel(startLine?: number | null, endLine?: number | null): string | null {
  if (!startLine || startLine < 1) return null;
  if (endLine && endLine > startLine) return `lines ${startLine}–${endLine}`;
  return `line ${startLine}`;
}
