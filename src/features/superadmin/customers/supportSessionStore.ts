import { create } from "zustand";
import type { SupportSession } from "@/api/superadminCustomers";

export const useSupportSessionStore = create<{
  session: SupportSession | null;
  start: (session: SupportSession) => void;
  clear: () => void;
}>((set) => ({
  session: null,
  start: (session) => set({ session }),
  clear: () => set({ session: null }),
}));
