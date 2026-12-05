import { create } from "zustand";

/** A short glow on map nodes (evidence chips): every canvas listens, and the one showing them
 * lights them up for a moment. Unlike selection it doesn't change what the side panel shows. */
interface FlashState {
  flash: { ids: string[]; n: number };
  flashOn: (ids: string[]) => void;
}

export const useFlash = create<FlashState>()((set, get) => ({
  flash: { ids: [], n: 0 },
  flashOn: (ids) => set({ flash: { ids, n: get().flash.n + 1 } }),
}));

export const FLASH_MS = 1800;
