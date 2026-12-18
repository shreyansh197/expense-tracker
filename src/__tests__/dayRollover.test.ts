/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

describe("uiStore day rollover", () => {
  afterEach(() => {
    jest.useRealTimers();
    jest.resetModules();
  });

  function load(at: Date) {
    jest.useFakeTimers().setSystemTime(at);
    jest.resetModules();
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@/stores/uiStore").useUIStore as typeof import("@/stores/uiStore").useUIStore;
  }

  test("rolls to the new month when the user was on the real current month", () => {
    const store = load(new Date(2026, 11, 31, 23, 59));
    expect(store.getState().currentMonth).toBe(12);
    jest.setSystemTime(new Date(2027, 0, 1, 0, 1));
    store.getState().rollDay();
    expect(store.getState().currentMonth).toBe(1);
    expect(store.getState().currentYear).toBe(2027);
    expect(store.getState().dayKey).toBe("2027-1-1");
  });

  test("a new day inside the same month only moves the day key", () => {
    const store = load(new Date(2026, 11, 15, 23, 59));
    jest.setSystemTime(new Date(2026, 11, 16, 0, 2));
    store.getState().rollDay();
    expect(store.getState().dayKey).toBe("2026-12-16");
    expect(store.getState().currentMonth).toBe(12);
  });

  test("someone looking at an older month keeps their view", () => {
    const store = load(new Date(2026, 11, 31, 23, 59));
    store.getState().setMonth(10, 2026);
    jest.setSystemTime(new Date(2027, 0, 1, 0, 1));
    store.getState().rollDay();
    expect(store.getState().currentMonth).toBe(10);
    expect(store.getState().currentYear).toBe(2026);
    expect(store.getState().dayKey).toBe("2027-1-1");
  });

  test("calling again on the same day changes nothing", () => {
    const store = load(new Date(2026, 5, 10, 9, 0));
    const before = store.getState();
    store.getState().rollDay();
    expect(store.getState()).toBe(before);
  });
});

describe("day rollover wiring", () => {
  test("clock-reading memos key on dayKey", () => {
    expect(readSource("hooks/useCalculations.ts")).toContain("[month, year, dayKey]");
    expect(readSource("components/home/useHomeLedger.ts")).toMatch(/year,\s+dayKey,/);
    expect(readSource("components/month/useMonthLedger.ts")).toMatch(/dayKey,\s+settings\.currency,/);
    expect(readSource("hooks/useMonthContext.ts")).toContain("useUIStore((s) => s.dayKey)");
  });
  test("AppShell runs the rollover hook", () => {
    expect(readSource("components/layout/AppShell.tsx")).toContain("useDayRollover()");
  });
  test("the hook listens for wake-up and arms a midnight timer", () => {
    const src = readSource("hooks/useDayRollover.ts");
    expect(src).toContain("visibilitychange");
    expect(src).toContain("pageshow");
    expect(src).toContain("setTimeout");
  });
});
