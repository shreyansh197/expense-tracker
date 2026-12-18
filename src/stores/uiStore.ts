import { create } from "zustand";

interface UIState {
  currentMonth: number;
  currentYear: number;
  /** Local calendar day the app last saw (`y-m-d`). Memos that read the clock key on it. */
  dayKey: string;
  setMonth: (month: number, year: number) => void;
  /** Move "today" forward when the local day has changed. Cheap to call often. */
  rollDay: () => void;
}

const keyOf = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const now = new Date();

/** The month every screen is looking at. */
export const useUIStore = create<UIState>((set) => ({
  currentMonth: now.getMonth() + 1,
  currentYear: now.getFullYear(),
  dayKey: keyOf(now),
  setMonth: (month, year) => set({ currentMonth: month, currentYear: year }),
  rollDay: () =>
    set((s) => {
      const today = new Date();
      const key = keyOf(today);
      if (key === s.dayKey) return s;
      const [py, pm] = s.dayKey.split("-").map(Number);
      // Only someone who was looking at "this month" follows it to the next.
      const onRealMonth = s.currentMonth === pm && s.currentYear === py;
      return {
        dayKey: key,
        ...(onRealMonth ? { currentMonth: today.getMonth() + 1, currentYear: today.getFullYear() } : {}),
      };
    }),
}));
