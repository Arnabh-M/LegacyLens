import { describe, expect, it } from "vitest";

import { buildSourceLines, lineRangeLabel } from "./source";

describe("SourceViewer helpers", () => {
  it("numbers lines from snippetStartLine and highlights startLine..endLine", () => {
    const lines = buildSourceLines("A\nB\nC\nD", 22, 23, 24);
    expect(lines).toEqual([
      { no: 22, text: "A", highlighted: false },
      { no: 23, text: "B", highlighted: true },
      { no: 24, text: "C", highlighted: true },
      { no: 25, text: "D", highlighted: false },
    ]);
  });

  it("highlights a single line when endLine is omitted", () => {
    const lines = buildSourceLines("01 X.\n05 Y.", 1, 2, null);
    expect(lines.map((l) => l.highlighted)).toEqual([false, true]);
  });

  it("formats line range labels cleanly", () => {
    expect(lineRangeLabel(null, null)).toBeNull();
    expect(lineRangeLabel(10, 10)).toBe("line 10");
    expect(lineRangeLabel(25, 30)).toBe("lines 25–30");
  });
});
