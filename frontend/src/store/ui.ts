import { create } from "zustand";

export interface Toast { id: number; text: string; tone: "info" | "warn" | "error" }

interface UiState {
  toasts: Toast[];
  shortcutsOpen: boolean;
  busy: string | null; // e.g. "Opening ACCOUNTS-CORE…"
  toast: (text: string, tone?: Toast["tone"]) => void;
  dismiss: (id: number) => void;
  setShortcutsOpen: (v: boolean) => void;
  setBusy: (v: string | null) => void;
}

let next = 1;

export const useUi = create<UiState>()((set, get) => ({
  toasts: [],
  shortcutsOpen: false,
  busy: null,
  toast: (text, tone = "info") => {
    const id = next++;
    set({ toasts: [...get().toasts.slice(-2), { id, text, tone }] });
    setTimeout(() => get().dismiss(id), tone === "error" ? 8000 : 5000);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setBusy: (busy) => set({ busy }),
}));
