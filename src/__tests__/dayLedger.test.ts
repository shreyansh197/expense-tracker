/// <reference types="jest" />
import {
  getEvenDailyShare,
  getAllowanceAfter,
  getDaySummaries,
  getDotSize,
  getRecurringOccurrenceDays,
  getPlannedByDay,
  getPlannedTotal,
  rankCategories,
  guessCategory,
  getRepeatCandidate,
} from "../lib/dayLedger";
import type { Expense, RecurringExpense } from "../types";

function exp(o: Partial<Expense> & { day: number; amount: number }): Expense {
  return {
    id: Math.random().toString(36).slice(2),
    category: "eat-out",
    month: 12,
    year: 2026,
    remark: "",
    isRecurring: false,
    createdAt: new Date(2026, 11, o.day, 12).getTime(),
    updatedAt: 0,
    deletedAt: null,
    deviceId: "t",
    ...o,
  };
}

function rec(o: Partial<RecurringExpense> & { day: number }): RecurringExpense {
  return {
    id: "r1",
    category: "sip-nps",
    amount: 2500,
    remark: "SIP",
    frequency: "monthly",
    active: true,
    createdAt: new Date(2026, 0, 1).getTime(),
    ...o,
  };
}

describe("getEvenDailyShare / getAllowanceAfter", () => {
  it("spreads the budget across the month", () => {
    expect(getEvenDailyShare(59486, 31)).toBe(1918.9);
    expect(getEvenDailyShare(0, 31)).toBe(0);
  });
  it("matches the Home number and can go negative", () => {
    expect(Math.floor(getAllowanceAfter(23349, 23))).toBe(1015);
    expect(Math.floor(getAllowanceAfter(23349, 23, 240))).toBe(1004);
    expect(getAllowanceAfter(1000, 10, 2000)).toBe(-100);
    expect(getAllowanceAfter(1000, 0)).toBe(0);
  });
});

describe("getDaySummaries", () => {
  const list = [
    exp({ day: 1, amount: 9500, isRecurring: true }),
    exp({ day: 1, amount: 120.1 }),
    exp({ day: 1, amount: 0.2 }),
    exp({ day: 2, amount: 1240 }),
    exp({ day: 2, amount: 50, deletedAt: 1 }),
    exp({ day: 3, amount: 99, month: 11 }),
  ];
  const days = getDaySummaries(list, 12, 2026, 1918.9);
  it("returns one entry per day of the month", () => {
    expect(days).toHaveLength(31);
    expect(days[30].day).toBe(31);
  });
  it("totals without float drift and flags over-share days", () => {
    expect(days[0]).toMatchObject({ total: 9620.3, count: 3, autoLogged: 1, over: true });
    expect(days[1]).toMatchObject({ total: 1240, count: 1, over: false });
  });
  it("ignores deleted rows and other months", () => {
    expect(days[2].total).toBe(0);
  });
});

describe("getDotSize", () => {
  it("is 0 for empty days and capped for huge ones", () => {
    expect(getDotSize(0)).toBe(0);
    expect(getDotSize(1_000_000)).toBe(36);
    expect(getDotSize(606)).toBeGreaterThan(10);
  });
});

describe("getRecurringOccurrenceDays", () => {
  it("monthly: the day, clamped to short months", () => {
    expect(getRecurringOccurrenceDays(rec({ day: 15 }), 12, 2026)).toEqual([15]);
    expect(getRecurringOccurrenceDays(rec({ day: 31 }), 2, 2026)).toEqual([28]);
  });
  it("weekly: every 7 days from the anchor", () => {
    // Anchored on Thu 1 Jan 2026 → Thursdays of December 2026.
    expect(getRecurringOccurrenceDays(rec({ day: 1, frequency: "weekly" }), 12, 2026)).toEqual([3, 10, 17, 24, 31]);
  });
  it("weekly: nothing before the rule starts, and starts on the anchor day", () => {
    const r = rec({ day: 20, frequency: "weekly", createdAt: new Date(2026, 11, 5).getTime() });
    expect(getRecurringOccurrenceDays(r, 11, 2026)).toEqual([]);
    expect(getRecurringOccurrenceDays(r, 12, 2026)).toEqual([20, 27]);
  });
  it("bi-weekly: every 14 days", () => {
    expect(getRecurringOccurrenceDays(rec({ day: 1, frequency: "bi-weekly" }), 1, 2026)).toEqual([1, 15, 29]);
  });
  it("quarterly and annual only fire in their months", () => {
    const q = rec({ day: 10, frequency: "quarterly", createdAt: new Date(2026, 0, 3).getTime() });
    expect(getRecurringOccurrenceDays(q, 4, 2026)).toEqual([10]);
    expect(getRecurringOccurrenceDays(q, 5, 2026)).toEqual([]);
    const a = rec({ day: 10, frequency: "annual", createdAt: new Date(2025, 11, 3).getTime() });
    expect(getRecurringOccurrenceDays(a, 12, 2026)).toEqual([10]);
    expect(getRecurringOccurrenceDays(a, 6, 2026)).toEqual([]);
  });
});

describe("getPlannedByDay", () => {
  const rules = [
    rec({ id: "a", day: 10, amount: 2500 }),
    rec({ id: "b", day: 15, amount: 5000 }),
    rec({ id: "c", day: 15, amount: 2500 }),
    rec({ id: "d", day: 5, amount: 99 }),
    rec({ id: "e", day: 20, amount: 1, active: false }),
  ];
  it("groups upcoming occurrences by day from today on", () => {
    const planned = getPlannedByDay(rules, [], 12, 2026, 8);
    expect([...planned.keys()].sort((x, y) => x - y)).toEqual([10, 15]);
    expect(getPlannedTotal(planned.get(15))).toBe(7500);
  });
  it("leaves out occurrences that were already logged", () => {
    const logged = [exp({ day: 10, amount: 2500, recurringId: "a", isRecurring: true })];
    expect(getPlannedByDay(rules, logged, 12, 2026, 1).has(10)).toBe(false);
  });
});

describe("rankCategories / guessCategory / getRepeatCandidate", () => {
  const now = new Date(2026, 11, 8, 13, 30);
  const list = [
    exp({ day: 7, amount: 1, category: "transport", createdAt: new Date(2026, 11, 7, 9).getTime() }),
    exp({ day: 6, amount: 1, category: "transport", createdAt: new Date(2026, 11, 6, 9).getTime() }),
    exp({ day: 5, amount: 1, category: "transport", createdAt: new Date(2026, 11, 5, 9).getTime() }),
    exp({ day: 7, amount: 1, category: "eat-out", createdAt: new Date(2026, 11, 7, 13).getTime() }),
    exp({ day: 6, amount: 1, category: "eat-out", createdAt: new Date(2026, 11, 6, 14).getTime() }),
    exp({ day: 7, amount: 563, category: "eat-out", remark: "Swiggy", createdAt: new Date(2026, 11, 7, 21).getTime() }),
    exp({ day: 7, amount: 9500, category: "committee", isRecurring: true, createdAt: new Date(2026, 11, 7, 23).getTime() }),
  ];
  it("ranks by recent use, keeping unused categories in order", () => {
    expect(rankCategories(list, ["groceries", "transport", "eat-out", "shopping"], now)).toEqual([
      "transport", "eat-out", "groceries", "shopping",
    ]);
  });
  it("guesses by time of day, then overall use, then fallback", () => {
    expect(guessCategory(list, now)).toBe("eat-out");
    expect(guessCategory(list, new Date(2026, 11, 8, 9))).toBe("transport");
    expect(guessCategory([], now, "miscellaneous")).toBe("miscellaneous");
  });
  it("will not let a plurality decide the hour", () => {
    // A catch-all for small, frequent payments has the most rows by
    // construction, so under the old count-the-most rule it won every
    // hour of every day and the guess never moved. Three of seven is the
    // most and is not a decision: the newest row answers instead.
    const at = (h: number, category: string, day: number) =>
      exp({ day, amount: 1, category, createdAt: new Date(2026, 11, day, h).getTime() });
    const plurality = [
      at(13, "small", 7), at(13, "small", 6), at(13, "small", 5),
      at(13, "groceries", 4), at(13, "transport", 3), at(13, "eat-out", 2), at(13, "shopping", 1),
      // Newest of all, and logged at an hour this guess cannot see.
      at(20, "groceries", 8),
    ];
    expect(guessCategory(plurality, now, "miscellaneous")).toBe("groceries");

    // Four at this hour, three of them the same: that is a majority, and
    // it beats the newer row.
    const majority = [
      at(13, "small", 7), at(13, "small", 6), at(13, "small", 5), at(13, "groceries", 4),
      at(20, "transport", 8),
    ];
    expect(guessCategory(majority, now, "miscellaneous")).toBe("small");
  });

  it("still answers when nothing carries a createdAt", () => {
    // CSV imports and rows synced from older clients have none, which used
    // to skip the hour test silently and hand the whole thing to raw count.
    const bare = [
      exp({ day: 2, amount: 1, category: "transport", createdAt: undefined }),
      exp({ day: 3, amount: 1, category: "groceries", createdAt: undefined }),
      exp({ day: 1, amount: 1, category: "transport", createdAt: undefined }),
    ];
    expect(guessCategory(bare, now, "miscellaneous")).toBe("groceries");
  });

  it("offers yesterday's last manual expense, never a recurring auto-log", () => {
    expect(getRepeatCandidate(list, now)?.remark).toBe("Swiggy");
    expect(getRepeatCandidate(list, new Date(2026, 11, 20))).toBeNull();
  });
});
