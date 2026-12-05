import { describe, expect, it } from "vitest";

import { describeHealth } from "./health";

describe("describeHealth", () => {
  const base = { status: "ok", neo4jError: null, llm: "disabled", llmEnabled: false, llmProvider: null, llmModel: null, warm: true } as const;
  it("reports loading, error and both DB states", () => {
    expect(describeHealth(undefined, null)).toBe("Checking the server…");
    expect(describeHealth(undefined, new Error("x"))).toContain("unreachable");
    expect(describeHealth({ ...base, neo4j: "reachable" }, null)).toBe("Server ok · Neo4j reachable");
    expect(describeHealth({ ...base, neo4j: "unreachable" }, null)).toContain("Neo4j unreachable");
  });
  it("says when the server is still warming up", () => {
    expect(describeHealth({ ...base, neo4j: "reachable", warm: false }, null)).toContain("warming up");
  });
});
