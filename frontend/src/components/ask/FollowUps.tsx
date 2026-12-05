import { MessageCircleQuestion } from "lucide-react";

import { useAsk } from "../../store/ask";

/** Next-question chips (BUILD_PLAN 13.3 step 5). Clicking one asks it like a typed question. */
export function FollowUps({ items, title = "Ask next", className = "mt-3" }: { items: string[]; title?: string; className?: string }) {
  const ask = useAsk((s) => s.ask);
  if (!items.length) return null;
  return (
    <div className={className}>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-muted"><MessageCircleQuestion className="h-3.5 w-3.5" aria-hidden /> {title}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {items.map((f) => (
          <button key={f} type="button" onClick={() => void ask(f)}
            className="rounded-full border border-line bg-raised px-2.5 py-1 text-left text-[12.5px] hover:border-accent">{f}</button>
        ))}
      </div>
    </div>
  );
}
