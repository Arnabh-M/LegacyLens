import { describe, expect, it } from "vitest";

import type { FieldCounts } from "../../api/types";
import { placeCard, spotlight } from "./place";
import { STEPS, TOUR_QUESTION, impactText, until } from "./steps";

const VIEW = { w: 1280, h: 575 }; // the user's real window
const CARD = { w: 372, h: 230 };

describe("placeCard", () => {
  it("centres the card when there is no target", () => {
    expect(placeCard(null, CARD, VIEW)).toEqual({ x: 454, y: 173, side: "centre" });
    expect(placeCard({ x: 10, y: 10, w: 0, h: 0 }, CARD, VIEW).side).toBe("centre"); // hidden element
  });
  it("prefers the right, then the left, then below, then above", () => {
    expect(placeCard({ x: 100, y: 100, w: 200, h: 40 }, CARD, VIEW).side).toBe("right");
    expect(placeCard({ x: 880, y: 70, w: 392, h: 480 }, CARD, VIEW)).toMatchObject({ side: "left", x: 880 - 14 - 372 }); // the side panel
    expect(placeCard({ x: 100, y: 60, w: 1100, h: 40 }, CARD, VIEW)).toMatchObject({ side: "below", y: 114 }); // the ask bar
    expect(placeCard({ x: 40, y: 330, w: 1200, h: 230 }, CARD, VIEW).side).toBe("above"); // the impact drawer
  });
  it("puts the card inside a target too big to sit beside (the map), never off screen", () => {
    const p = placeCard({ x: 0, y: 100, w: 1280, h: 475 }, CARD, VIEW);
    expect(p.side).toBe("inside");
    expect(p.x).toBeGreaterThanOrEqual(12);
    expect(p.y + CARD.h).toBeLessThanOrEqual(VIEW.h - 12);
  });
  it("keeps a side placement inside the window vertically", () => {
    const p = placeCard({ x: 100, y: 540, w: 200, h: 30 }, CARD, VIEW);
    expect(p.y + CARD.h).toBeLessThanOrEqual(VIEW.h - 12);
  });
});

describe("spotlight", () => {
  it("adds air around the target and stays inside the window", () => {
    expect(spotlight({ x: 100, y: 100, w: 50, h: 20 }, VIEW)).toEqual({ x: 94, y: 94, w: 62, h: 32 });
    expect(spotlight({ x: 0, y: 0, w: 1280, h: 575 }, VIEW)).toEqual({ x: 0, y: 0, w: 1280, h: 575 });
  });
});

describe("tour steps", () => {
  it("follow the demo story in order, each with a target that exists in the app", () => {
    expect(STEPS.map((s) => s.id)).toEqual(["welcome", "map", "ask", "card", "impact", "table", "lineage", "details", "export"]);
    expect(STEPS[0]!.target).toBeNull();
    for (const s of STEPS.slice(1)) expect(s.target).toMatch(/^\[data-tour=[a-z-]+\]$/);
  });
  it("ask the acceptance question, which routes to a vetted template (no AI)", () => {
    expect(TOUR_QUESTION).toBe("What is affected if CUST-ACCT-NO changes length?");
    expect(STEPS.find((s) => s.id === "ask")!.body({ counts: null, risk: null })).toContain(TOUR_QUESTION);
  });
  it("quote the live numbers of the blast radius", () => {
    const counts: FieldCounts = { programsUsing: 25, programsIncludeOnly: 5, programsViaTables: 0, tables: 3, columns: 3,
      rules: 6, jobs: 4, transactions: 2, unresolved: 2, hiddenInferred: 0 };
    const t = impactText({ counts, risk: 78 });
    expect(t).toContain("25 programs use it (5 more only include its copybook), 3 tables, 6 business rules and 4 scheduled jobs.");
    expect(t).toContain("2 calls could only be resolved at run time");
    expect(impactText({ counts: { ...counts, tables: 1, unresolved: 0 }, risk: null })).toContain("1 table,");
    expect(impactText({ counts: null, risk: null })).toContain("hop by hop");
  });
  it("say ACCTUPD's risk when it is known", () => {
    const details = STEPS.find((s) => s.id === "details")!;
    expect(details.body({ counts: null, risk: 78 })).toContain("risk 78 of 100");
    expect(details.body({ counts: null, risk: null })).toContain("with its risk score");
  });
});

describe("until", () => {
  it("resolves once the condition holds, and gives up after its limit", async () => {
    let n = 0;
    await until(() => ++n >= 3, 1000, 1);
    expect(n).toBe(3);
    await expect(until(() => false, 20, 5)).rejects.toThrow("slow");
  });
});

describe("the dev accessibility audit", () => {
  it("lists the worst problems first, with at most five places each", async () => {
    const { summarise } = await import("../../dev/a11y");
    const node = (t: string) => ({ target: [t] });
    const out = summarise([
      { id: "region", impact: "moderate", help: "In a landmark", nodes: [node("#a")] },
      { id: "button-name", impact: "critical", help: "Buttons have names", nodes: Array.from({ length: 7 }, (_, i) => node(`#b${i}`)) },
    ]);
    expect(out.map((f) => f.id)).toEqual(["button-name", "region"]);
    expect(out[0]!.nodes).toHaveLength(5);
  });
});
