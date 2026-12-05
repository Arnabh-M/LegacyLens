import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/600.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import "./store/fresh"; // first: `?fresh` clears saved state before the stores read it
import App from "./App";
import { useSession } from "./store/session";
import "./styles/index.css";
import { applyTheme } from "./theme/tokens";

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 5 * 60_000, retry: 1, refetchOnWindowFocus: false } },
});

// Theme before the first paint, then follow the toggle.
applyTheme(useSession.getState().theme);
useSession.subscribe((s, prev) => { if (s.theme !== prev.theme) applyTheme(s.theme); });

// Dev only: `?a11y` loads the axe-core audit (Alt+Shift+A). Not in the production bundle.
if (import.meta.env.DEV && new URLSearchParams(location.search).has("a11y"))
  void import("./dev/a11y").then((m) => m.startAudit());

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </StrictMode>,
);
