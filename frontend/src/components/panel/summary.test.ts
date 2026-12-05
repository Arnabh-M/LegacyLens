import { describe, expect, it } from "vitest";

import { summarize } from "./summary";

describe("summarize", () => {
  it("explains a hub program in plain words", () => {
    const text = summarize({ label: "Program", name: "ACCTUPD",
      props: { summary: "Updates account records.", fanIn: 28, fanOut: 5 } });
    expect(text).toBe("Updates account records. 28 other programs depend on it, so a change here ripples widely.");
  });
  it("is honest about unresolved calls", () => {
    expect(summarize({ label: "Unknown", name: "CALL WS-PGM-NAME",
      props: { reason: "WS-PGM-NAME has 2 possible values", candidates: ["LNACCT01", "CRXFER17"] } }))
      .toMatch(/couldn't work out.*LNACCT01 or CRXFER17/);
  });
  it("keeps the real COBOL detail", () => {
    expect(summarize({ label: "Field", name: "CUST-ACCT-NO", props: { copybook: "CUSTREC", pic: "PIC 9(10)", length: 10 } }))
      .toBe("A data item in copybook CUSTREC, declared PIC 9(10) (10 characters).");
  });
  it("never crashes on missing props", () => {
    for (const label of ["Domain", "Module", "Program", "Paragraph", "Copybook", "Field", "Table", "Column",
      "BusinessRule", "Job", "Transaction", "Unknown", "System"] as const)
      expect(summarize({ label, name: "X", props: {} }).length).toBeGreaterThan(10);
  });
});
