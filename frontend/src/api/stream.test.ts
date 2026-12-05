import { describe, expect, it } from "vitest";

import { streamUrl } from "./stream";

describe("impact stream URL", () => {
  it("encodes every parameter and defaults the mode to auto", () => {
    const url = new URL(streamUrl({ nodeId: "Field:CUST-ACCT-NO", direction: "both", maxDepth: 3, includeInferred: false }), "http://x");
    expect(url.pathname).toBe("/api/impact/stream");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      nodeId: "Field:CUST-ACCT-NO", direction: "both", maxDepth: "3", includeInferred: "false", mode: "auto",
    });
  });

  it("adds field-mode options only when given, trimmed", () => {
    const url = new URL(streamUrl({ nodeId: "Field:X", direction: "down", maxDepth: 2, includeInferred: true,
      limit: 140, changeType: "length", newPic: "  9(12) " }), "http://x");
    expect(url.searchParams.get("newPic")).toBe("9(12)");
    expect(url.searchParams.get("changeType")).toBe("length");
    expect(url.searchParams.get("limit")).toBe("140");
    const blank = new URL(streamUrl({ nodeId: "Field:X", direction: "down", maxDepth: 2, includeInferred: true, newPic: " " }), "http://x");
    expect(blank.searchParams.has("newPic")).toBe(false);
  });
});
