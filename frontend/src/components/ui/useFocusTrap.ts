import { useEffect, type RefObject } from "react";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

// The last thing focused outside a modal dialog. A dialog's own autoFocus runs before its
// effects, so by then document.activeElement is already inside it: remember the opener here.
let opener: HTMLElement | null = null;
if (typeof document !== "undefined") {
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (t instanceof HTMLElement && !t.closest("[aria-modal='true']")) opener = t;
  });
}

/** Pure (unit-tested): where focus goes back to, the element focused before the dialog opened. */
export function returnTarget<T>(active: T | null, inDialog: (x: T) => boolean, last: T | null): T | null {
  if (active && !inDialog(active)) return active;
  return last && !inDialog(last) ? last : null;
}

/** For dialogs (D-072): focus moves in, Tab and Shift+Tab stay in, and focus goes back to where
 * it was when the dialog closes. A child with autoFocus keeps its focus. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, active: boolean): void {
  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const now = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const before = returnTarget(now, (x) => el.contains(x), opener);
    const items = () => Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (!el.contains(document.activeElement)) (items()[0] ?? el).focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const list = items();
      const first = list[0];
      const last = list[list.length - 1];
      if (!first || !last) { e.preventDefault(); return; }
      const now = document.activeElement;
      if (!el.contains(now)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && now === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && now === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (before?.isConnected) before.focus();
    };
  }, [ref, active]);
}
