import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError, friendlyMessage, request } from "./client";

afterEach(() => vi.unstubAllGlobals());

describe("friendlyMessage", () => {
  it("speaks human, never shows codes", () => {
    for (const s of [0, 401, 404, 422, 429, 500, 503, 504]) {
      const msg = friendlyMessage(s);
      expect(msg).not.toMatch(/\b\d{3}\b/);
      expect(msg.length).toBeGreaterThan(20);
    }
  });
  it("points at Docker when the server is unreachable", () => {
    expect(friendlyMessage(0)).toMatch(/Docker/);
  });
  it("explains a bad connect address", () => {
    expect(friendlyMessage(422, "", "/connect")).toMatch(/bolt:\/\//);
  });
  it("explains that a hosted copy can't connect elsewhere", () => {
    expect(friendlyMessage(403, "", "/connect")).toMatch(/run LegacyLens locally/);
  });
  it("says how long to wait when questions are rate limited", () => {
    expect(friendlyMessage(429, "Too many questions in a minute. Try again in 12 s.", "/ask"))
      .toMatch(/12 seconds/);
    expect(friendlyMessage(429)).toMatch(/a moment/);
  });
  it("passes on the verify endpoint's own sentences, but not raw field errors", () => {
    expect(friendlyMessage(404, "There is no program named FOO in this database.", "/verify")).toMatch(/FOO/);
    expect(friendlyMessage(422, '[{"loc":["body","reason"]}]', "/verify")).toMatch(/10\+ characters/);
    expect(friendlyMessage(500, "Traceback", "/verify")).not.toMatch(/Traceback/);
  });
});

describe("request", () => {
  it("builds the URL and parses JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: 1 })));
    vi.stubGlobal("fetch", fetchMock);
    await expect(request("/search", { params: { q: "CUST ACCT", limit: 5, x: undefined } }))
      .resolves.toEqual({ ok: 1 });
    expect(fetchMock.mock.calls[0]?.[0]).toBe("/api/search?q=CUST+ACCT&limit=5");
  });

  it("turns an HTTP error into a friendly ApiError", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: "Could not connect: AuthError" }), { status: 401 })));
    const err = await request("/connect", { method: "POST", body: {} }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    expect((err as ApiError).friendly).toMatch(/refused/);
    expect((err as ApiError).detail).toBe("Could not connect: AuthError");
  });

  it("reports a network failure as status 0", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const err = (await request("/schema").catch((e: unknown) => e)) as ApiError;
    expect(err.status).toBe(0);
    expect(err.friendly).toMatch(/Docker/);
  });

  it("times out", async () => {
    vi.stubGlobal("fetch", vi.fn((_u: string, init: RequestInit) => new Promise((_r, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    })));
    const err = (await request("/schema", { timeoutMs: 20 }).catch((e: unknown) => e)) as ApiError;
    expect(err.detail).toBe("timeout");
    expect(err.friendly).toMatch(/too long/);
  });
});
