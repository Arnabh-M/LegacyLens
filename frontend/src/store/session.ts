import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type { ConnectResponse } from "../api/types";
import type { Role } from "../theme/labels";
import type { ThemeName } from "../theme/tokens";

interface SessionState {
  theme: ThemeName;
  role: Role | null;
  /** The connection lives on the server; we keep only what it told us. Never the password. */
  connection: ConnectResponse | null;
  startHereDismissed: boolean;
  /** The 60-second tour was offered (taken or declined): don't offer it again on arrival. */
  tourSeen: boolean;
  setTheme: (t: ThemeName) => void;
  setRole: (r: Role) => void;
  setConnection: (c: ConnectResponse | null) => void;
  dismissStartHere: (v?: boolean) => void;
  setTourSeen: (v: boolean) => void;
}

/** localStorage can throw (private mode, quota): never let that break the app. */
const safeStorage = createJSONStorage(() => ({
  getItem: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } },
  removeItem: (k: string) => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
}));

export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      theme: "dark",
      role: null,
      connection: null,
      startHereDismissed: false,
      tourSeen: false,
      setTheme: (theme) => set({ theme }),
      setRole: (role) => set({ role }),
      setConnection: (connection) => set({ connection }),
      dismissStartHere: (v = true) => set({ startHereDismissed: v }),
      setTourSeen: (tourSeen) => set({ tourSeen }),
    }),
    {
      name: "legacylens.session",
      storage: safeStorage,
      // Only preferences persist; the connection is re-made on each visit.
      partialize: (s) => ({ theme: s.theme, role: s.role, startHereDismissed: s.startHereDismissed, tourSeen: s.tourSeen }),
    },
  ),
);

export { safeStorage };
