import { describe, expect, it } from "vitest";

import { defaultWording } from "../explain/evidence";
import { HOME, homeOf } from "./home";

describe("role homes (D-067)", () => {
  it("starts a business analyst on cards in business wording, with the table suggested", () => {
    expect(HOME.business).toMatchObject({ lens: "cards", suggested: "table", wording: "business", cypherOpen: false, map: "areas" });
    expect(defaultWording("business")).toBe("business");
  });
  it("starts an architect on the map at module level, with the matrix suggested, grouped by cluster", () => {
    expect(HOME.architect).toMatchObject({ lens: "graph", suggested: "matrix", map: "modules", groupBy: "cluster" });
  });
  it("starts a developer at program level with the query open and technical wording", () => {
    expect(HOME.developer).toMatchObject({ lens: "graph", map: "programs", cypherOpen: true, wording: "developer" });
    expect(defaultWording("developer")).toBe("developer");
  });
  it("falls back to the architect's home before a role is picked", () => {
    expect(homeOf(null)).toBe(HOME.architect);
  });
  it("never suggests the lens a role already starts on", () => {
    for (const h of Object.values(HOME)) expect(h.suggested).not.toBe(h.lens);
  });
});
