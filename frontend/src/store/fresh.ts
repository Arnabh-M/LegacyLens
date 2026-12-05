// `?fresh` in the address (the demo's start link, printed by `make demo`): forget what this browser
// saved (role, tour seen, theme, map layout), so the presenter starts at the Connect screen.
// A side-effect module, imported first in main.tsx: the stores read localStorage when they load.

export const FRESH_PARAM = "fresh";

/** Pure (unit-tested): the saved keys to remove. Only LegacyLens's own keys. */
export function keysToForget(keys: string[]): string[] {
  return keys.filter((k) => k.startsWith("legacylens."));
}

function forget(): void {
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(FRESH_PARAM)) return;
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? "");
    for (const k of keysToForget(keys)) localStorage.removeItem(k);
    url.searchParams.delete(FRESH_PARAM);
    window.history.replaceState(null, "", url.toString()); // a reload doesn't wipe again
  } catch { /* storage blocked: nothing saved to forget */ }
}

if (typeof window !== "undefined") forget();
