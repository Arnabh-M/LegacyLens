import { useId } from "react";

/** LegacyLens mark: a lens (orange → blue ring) with a small dependency graph inside it. */
export function LogoMark({ size = 32 }: { size?: number }) {
  const gid = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" style={{ stopColor: "var(--ll-accent)" }} />
          <stop offset="1" style={{ stopColor: "var(--ll-info)" }} />
        </linearGradient>
      </defs>
      <circle cx="17" cy="17" r="13" fill="none" stroke={`url(#${gid})`} strokeWidth="3.2" />
      <path d="M26.5 26.5 L36 36" stroke={`url(#${gid})`} strokeWidth="4" strokeLinecap="round" />
      <path d="M11 20 L17 11 L23 19 M17 11 L17 22.5" style={{ stroke: "var(--ll-text)" }} strokeWidth="1.6" fill="none" opacity=".8" />
      <circle cx="17" cy="11" r="2.7" style={{ fill: "var(--ll-accent)" }} />
      <circle cx="11" cy="20" r="2.2" style={{ fill: "var(--ll-info)" }} />
      <circle cx="23" cy="19" r="2.2" style={{ fill: "var(--ll-info)" }} />
      <circle cx="17" cy="22.5" r="1.8" style={{ fill: "var(--ll-text)" }} />
    </svg>
  );
}

export function Logo({ size = 30, tagline = false }: { size?: number; tagline?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={size} />
      <div className="leading-tight">
        <div className="font-bold tracking-tight" style={{ fontSize: size * 0.6 }}>
          Legacy<span className="font-normal text-muted">Lens</span>
        </div>
        {tagline && (
          <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
            COBOL knowledge-graph explorer
          </div>
        )}
      </div>
    </div>
  );
}
