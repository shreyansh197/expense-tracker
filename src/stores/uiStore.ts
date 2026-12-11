import { create } from "zustand";

interface UIState {
  currentMonth: number;
  currentYear: number;
  setMonth: (month: number, year: number) => void;
}

const now = new Date();

/** The month every screen is looking at. */
export const useUIStore = create<UIState>((set) => ({
  currentMonth: now.getMonth() + 1,
  currentYear: now.getFullYear(),
  setMonth: (month, year) => set({ currentMonth: month, currentYear: year }),
}));
