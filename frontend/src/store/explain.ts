import { create } from "zustand";

/** Explanations are fetched on demand (each may use the free-tier LLM quota). Once the user has
 * pressed Explain, later selections are explained automatically until the page is reloaded. */
interface ExplainPrefs {
  auto: boolean;
  setAuto: (auto: boolean) => void;
}

export const useExplainPrefs = create<ExplainPrefs>()((set) => ({
  auto: false,
  setAuto: (auto) => set({ auto }),
}));
