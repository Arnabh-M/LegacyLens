import { describe, expect, it } from "vitest";
import { CARDDEMO_EXAMPLES, SYNTHETIC_EXAMPLES, examplesForNodes, isCardDemoGraph } from "./askExamples";

describe("askExamples dataset detection", () => {
  it("detects CardDemo immediately from top-level overview Domain nodes", () => {
    const overviewNodes = {
      "Domain:AUTHORIZATION": { id: "Domain:AUTHORIZATION", label: "Domain" as const, name: "AUTHORIZATION" },
      "Domain:BILLING": { id: "Domain:BILLING", label: "Domain" as const, name: "BILLING" },
      "Domain:TRANSACTIONS": { id: "Domain:TRANSACTIONS", label: "Domain" as const, name: "TRANSACTIONS" },
    };
    expect(isCardDemoGraph(overviewNodes)).toBe(true);
    expect(examplesForNodes(overviewNodes)).toEqual(CARDDEMO_EXAMPLES);
  });

  it("detects CardDemo from expanded Field or Program nodes", () => {
    expect(isCardDemoGraph({
      "Field:ACCT-ID": { id: "Field:ACCT-ID", label: "Field" as const, name: "ACCT-ID" },
    })).toBe(true);
    expect(isCardDemoGraph({
      "Program:CBACT01C": { id: "Program:CBACT01C", label: "Program" as const, name: "CBACT01C" },
    })).toBe(true);
  });

  it("returns Synthetic examples on Synthetic domain/program nodes and empty state", () => {
    expect(examplesForNodes({})).toEqual(SYNTHETIC_EXAMPLES);
    const syntheticNodes = {
      "Domain:Deposits": { id: "Domain:Deposits", label: "Domain" as const, name: "Deposits" },
      "Domain:Loans": { id: "Domain:Loans", label: "Domain" as const, name: "Loans" },
      "Program:ACCTUPD": { id: "Program:ACCTUPD", label: "Program" as const, name: "ACCTUPD" },
    };
    expect(isCardDemoGraph(syntheticNodes)).toBe(false);
    expect(examplesForNodes(syntheticNodes)).toEqual(SYNTHETIC_EXAMPLES);
  });
});
