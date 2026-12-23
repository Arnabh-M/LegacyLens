// Pure helpers for expert verification (D-078). Unit-tested in verify.test.ts.

/** The server's rules, checked before sending so the button only enables when it will work. */
export const PROGRAM = /^[A-Z0-9@#$_-]{1,40}$/;

export function normaliseProgram(s: string): string {
  return s.trim().toUpperCase();
}

export function canSubmit(f: { target: string; expert: string; reason: string }): boolean {
  const oneLine = (s: string) => [...s].every((ch) => { const c = ch.charCodeAt(0); return c >= 32 && c !== 127; });
  return PROGRAM.test(f.target) && f.expert.length >= 2 && f.expert.length <= 60 && oneLine(f.expert)
    && f.reason.length >= 10 && f.reason.length <= 400 && oneLine(f.reason);
}

/** "23 Dec 2026, 09:41" in the viewer's time zone; the raw text if it isn't a date. */
export function whenText(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
