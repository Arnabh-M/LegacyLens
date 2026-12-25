import { describe, expect, it } from "vitest";

import type { RecoveryGuide } from "../../api/types";
import { failedLabel, groupData, recoveryReport } from "./recovery";

const g: RecoveryGuide = {
  jobId: "Job:NIGHTLY-POST", job: "NIGHTLY-POST", member: "NIGHTLYP.jcl", schedule: "Nightly 23:30",
  failedProgram: "ACCTRECN", failedStep: "STEP020",
  steps: [
    { step: "STEP010", programId: "Program:PAYPOST", program: "PAYPOST", evidence: "NIGHTLYP.jcl:22", confidence: "certain", status: "done" },
    { step: "STEP020", programId: "Program:ACCTRECN", program: "ACCTRECN", evidence: "NIGHTLYP.jcl:34", confidence: "certain", status: "failed" },
  ],
  dataAtRisk: [
    { tableId: "Table:ACCT_BAL", table: "ACCT_BAL", stepProgram: "ACCTRECN", writer: "ACCTUPD", evidence: "ACCTUPD.cbl:731", paragraph: null, confidence: "certain", sensitive: true, state: "half_written" },
    { tableId: "Table:ACCT_BAL", table: "ACCT_BAL", stepProgram: "ACCTRECN", writer: "ACCTVAL", evidence: "ACCTVAL.cbl:1", paragraph: null, confidence: "certain", sensitive: false, state: "half_written" },
    { tableId: "Table:TXN_HIST", table: "TXN_HIST", stepProgram: "PAYPOST", writer: "PAYPOST", evidence: "PAYPOST.cbl:642", paragraph: null, confidence: "certain", sensitive: false, state: "written" },
  ],
  waiting: [{ programId: "Program:ACCTSTMT", program: "ACCTSTMT", tables: ["TXN_HIST"], evidence: ["ACCTSTMT.cbl:645"], confidence: "inferred", jobs: ["EOM-STMT"] }],
  unconfirmed: [{ program: "ACCTUPD", hint: "CALL WS-PGM-NAME", evidence: "ACCTUPD.cbl:778", reason: null }],
  checklist: [{ text: "Restart from STEP020 (ACCTRECN).", evidence: ["NIGHTLYP.jcl:34"] }],
  signOff: "Sensitive data involved (ACCT_BAL).", truncated: false,
};

describe("recovery guide helpers", () => {
  it("groups writes per table, merging writers and the sensitive flag", () => {
    const [t] = groupData(g.dataAtRisk, "half_written");
    expect(t).toMatchObject({ table: "ACCT_BAL", sensitive: true, writers: ["ACCTUPD", "ACCTVAL"] });
    expect(groupData(g.dataAtRisk, "not_written")).toEqual([]);
  });

  it("labels the failed step with or without a step name", () => {
    expect(failedLabel(g)).toBe("STEP020 (ACCTRECN)");
    expect(failedLabel({ failedStep: null, failedProgram: "X" })).toBe("X");
  });

  it("writes a Markdown report that says it is only a suggestion", () => {
    const md = recoveryReport(g, new Date("2026-12-25T10:00:00Z"), "neo4j");
    expect(md).toContain("# Recovery guide: NIGHTLY-POST, STEP020 (ACCTRECN) failed");
    expect(md).toContain("Suggested, not a runbook");
    expect(md).toContain("1. Restart from STEP020 (ACCTRECN).");
    expect(md).toContain("| May be half-written | `ACCT_BAL` | yes |");
    expect(md).toContain("`ACCTUPD`: CALL WS-PGM-NAME (ACCTUPD.cbl:778)");
    expect(md).toContain("Sign-off");
  });
});
