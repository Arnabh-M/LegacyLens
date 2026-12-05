import type { ButtonHTMLAttributes } from "react";

type Tone = "primary" | "secondary" | "ghost";

const tones: Record<Tone, string> = {
  primary: "bg-accent text-on-accent border-accent hover:brightness-110",
  secondary: "bg-raised text-ink border-line hover:border-line-strong",
  ghost: "bg-transparent text-muted border-transparent hover:bg-raised hover:text-ink",
};

export function Button({
  tone = "secondary", size = "md", className = "", ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; size?: "sm" | "md" | "lg" }) {
  const h = size === "sm" ? "h-8 px-3 text-[13px]" : size === "lg" ? "h-12 px-5 text-[15px]" : "h-10 px-4";
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-[10px] border font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${h} ${tones[tone]} ${className}`}
      {...rest}
    />
  );
}
