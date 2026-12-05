import { describe, expect, it } from "vitest";

import { returnTarget } from "./useFocusTrap";

describe("returnTarget", () => {
  const inDialog = (x: string) => x.startsWith("dialog:");

  it("returns to the element that had focus when the dialog opened", () => {
    expect(returnTarget("export", inDialog, null)).toBe("export");
  });
  it("uses the last element focused outside when autoFocus already moved focus inside", () => {
    expect(returnTarget("dialog:download", inDialog, "export")).toBe("export");
    expect(returnTarget("dialog:download", inDialog, "dialog:close")).toBeNull(); // never back into the closing dialog
    expect(returnTarget(null, inDialog, null)).toBeNull();
  });
});
