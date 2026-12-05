import { AlertTriangle, Info, X, XCircle } from "lucide-react";

import { useUi } from "../../store/ui";

const icon = { info: Info, warn: AlertTriangle, error: XCircle };
const tone = { info: "text-info", warn: "text-warn", error: "text-danger" };

export function Toaster() {
  const toasts = useUi((s) => s.toasts);
  const dismiss = useUi((s) => s.dismiss);
  return (
    <div className="pointer-events-none fixed bottom-20 left-1/2 z-50 flex w-[520px] max-w-[90vw] -translate-x-1/2 flex-col gap-2"
      aria-live="polite">
      {toasts.map((t) => {
        const Icon = icon[t.tone];
        return (
          <div key={t.id} className="ll-panel ll-enter pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 text-sm"
            role={t.tone === "error" ? "alert" : "status"}>
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone[t.tone]}`} aria-hidden />
            <span className="flex-1 leading-snug">{t.text}</span>
            <button type="button" aria-label="Dismiss" onClick={() => dismiss(t.id)} className="text-muted hover:text-ink">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`ll-skeleton ${className}`} aria-hidden />;
}
