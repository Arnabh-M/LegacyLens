import { describe, expect, it } from "vitest";

import { contrast } from "./contrast";
import { SX, SX_TEXT_PAIRS, sxVars } from "./schematic";

describe("schematic tokens: every text/fill pair is readable (≥ 4.5:1)", () => {
  for (const name of ["light", "dark"] as const) {
    for (const { fg, bg } of SX_TEXT_PAIRS) {
      it(`${name}: ${fg} on ${bg}`, () => {
        expect(contrast(SX[name][fg], SX[name][bg])).toBeGreaterThanOrEqual(4.5);
      });
    }
    it(`${name}: lines are visible on the paper (≥ 3:1)`, () => {
      for (const c of ["ink", "upstream", "downstream", "inkMuted"] as const)
        expect(contrast(SX[name][c], SX[name].paper)).toBeGreaterThanOrEqual(3);
    });
  }

  it("aliases every classic token name, so old components keep working inside the workspace", () => {
    const v = sxVars("light");
    for (const k of ["--ll-canvas", "--ll-surface", "--ll-accent", "--ll-text", "--ll-muted", "--ll-border"]) expect(v[k]).toBeTruthy();
    expect(v["--sx-paper"]).toBe(SX.light.paper);
  });
});
