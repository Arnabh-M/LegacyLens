import { describe, expect, it } from "vitest";

import { keysToForget } from "./fresh";
import { outageOf, useNet } from "./net";

describe("outageOf", () => {
  it("is an outage only when nothing answered, or Neo4j is down behind the server", () => {
    expect(outageOf(0, "network")).toBe("server");
    expect(outageOf(503, "")).toBe("neo4j");
    expect(outageOf(0, "timeout")).toBeNull(); // the server is there, just slow
    expect(outageOf(0, "cancelled")).toBeNull(); // we stopped it ourselves
    expect(outageOf(504, "")).toBeNull();
    expect(outageOf(500, "")).toBeNull();
  });
});

describe("useNet", () => {
  it("clears the outage on the next good answer and keeps the last server time", () => {
    useNet.getState().failed("server");
    expect(useNet.getState().outage).toBe("server");
    useNet.getState().ok("/overview", 42);
    expect(useNet.getState()).toMatchObject({ outage: null, last: { path: "/overview", ms: 42 } });
    useNet.getState().ok("/stream", null); // no timing header: the last time stays
    expect(useNet.getState().last).toEqual({ path: "/overview", ms: 42 });
  });
});

describe("?fresh", () => {
  it("forgets only LegacyLens's own saved keys", () => {
    expect(keysToForget(["legacylens.session", "legacylens.layout.v1", "other-app", ""])).toEqual(
      ["legacylens.session", "legacylens.layout.v1"]);
  });
});
