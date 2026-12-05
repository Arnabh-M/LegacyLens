import { create } from "zustand";

import { STEPS } from "../components/tour/steps";
import { useSession } from "./session";

/** working: the step's action is running · slow: it passed its time limit · failed: it errored. */
export type TourStatus = "working" | "ready" | "slow" | "failed";

interface TourState {
  step: number | null; // null = no tour
  status: TourStatus;
  message: string;
  open: (at?: number) => void;
  go: (step: number) => void;
  close: () => void;
  setStatus: (status: TourStatus, message?: string) => void;
}

export const useTour = create<TourState>()((set, get) => ({
  step: null,
  status: "ready",
  message: "",
  open: (at = 0) => set({ step: at, status: "ready", message: "" }),
  go: (step) => {
    if (step < 0) return;
    if (step >= STEPS.length) { get().close(); return; }
    set({ step, status: "ready", message: "" });
  },
  close: () => {
    set({ step: null });
    useSession.getState().setTourSeen(true);
  },
  setStatus: (status, message = "") => set({ status, message }),
}));
