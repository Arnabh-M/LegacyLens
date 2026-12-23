import { describe, expect, it } from "vitest";

import { canSubmit, normaliseProgram, whenText } from "./verify";

const ok = { target: "LNACCT01", expert: "Ana Expert", reason: "WS-PGM-NAME is set from a constant." };

describe("verify form", () => {
  it("accepts a complete form", () => {
    expect(canSubmit(ok)).toBe(true);
    expect(normaliseProgram("  lnacct01 ")).toBe("LNACCT01");
  });

  it("matches the server's rules, so a bad form never reaches it", () => {
    expect(canSubmit({ ...ok, target: "" })).toBe(false);
    expect(canSubmit({ ...ok, target: "ACCT VAL) DELETE" })).toBe(false);
    expect(canSubmit({ ...ok, expert: "A" })).toBe(false);
    expect(canSubmit({ ...ok, reason: "too short" })).toBe(false);
    expect(canSubmit({ ...ok, expert: "Eve\nforged" })).toBe(false);
  });

  it("shows the time readably, and never hides a value it can't read", () => {
    expect(whenText("2026-12-23T09:41:00+00:00")).toMatch(/Dec 2026/);
    expect(whenText("not a date")).toBe("not a date");
  });
});
