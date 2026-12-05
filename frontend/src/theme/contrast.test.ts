import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { contrast } from "./contrast";
import { LABELS } from "./labels";
import { THEMES, TEXT_PAIRS, UI_PAIRS, type ThemeName } from "./tokens";

const themes = Object.keys(THEMES) as ThemeName[];

describe("contrast: every text stays readable (WCAG AA)", () => {
  it("knows the reference values", () => {
    expect(contrast("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrast("#777777", "#FFFFFF")).toBeCloseTo(4.48, 2);
  });

  for (const name of themes) {
    const t = THEMES[name];
    for (const { fg, bg, min } of [...TEXT_PAIRS, ...UI_PAIRS]) {
      it(`${name}: ${fg} on ${bg} >= ${min}:1`, () => {
        expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
      });
    }
    it(`${name}: every node colour is visible on the canvas (>= 3:1) and as text on panels`, () => {
      for (const [label, meta] of Object.entries(LABELS)) {
        const c = meta.color[name];
        expect(contrast(c, t.canvas), `${label} on canvas`).toBeGreaterThanOrEqual(3);
        expect(contrast(c, t.surface), `${label} on surface`).toBeGreaterThanOrEqual(3);
      }
    });
  }
});

describe("no raw colours outside the theme", () => {
  it("components use tokens, never hex values", () => {
    const root = join(__dirname, "..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f);
        if (statSync(p).isDirectory()) { if (f !== "theme") walk(p); continue; }
        if (!/\.(tsx?|css)$/.test(f) || f.endsWith(".test.ts")) continue;
        if (/#[0-9a-fA-F]{6}\b/.test(readFileSync(p, "utf8"))) offenders.push(p);
      }
    };
    walk(root);
    expect(offenders).toEqual([]);
  });
});
