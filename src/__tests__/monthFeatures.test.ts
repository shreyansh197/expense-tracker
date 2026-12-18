import type { Expense, RecurringExpense } from "@/types";
import { effectiveEssentials, splitHadChose, shareInWords, toggleEssential, DEFAULT_ESSENTIALS } from "@/lib/essentials";
import { findPriceRise, recurringYear } from "@/lib/recurringYear";
import { closeLine, closeMonth, ordinal, worstWeek } from "@/lib/monthClose";
import { reviewYear } from "@/lib/yearReview";
import { judgeWish, makeWish, monthName, sortVerdicts, typicalMonthlySurplus } from "@/lib/wishlist";
import { forecastMonth, getMonthSpine } from "@/lib/monthModel";

let n = 0;
function e(p: Partial<Expense> & { amount: number; day: number; month?: number; year?: number; category?: string }): Expense {
  n += 1;
  return {
    id: `e${n}`,
    category: p.category ?? "shopping",
    amount: p.amount,
    day: p.day,
    month: p.month ?? 12,
    year: p.year ?? 2026,
    remark: p.remark,
    isRecurring: p.isRecurring,
    recurringId: p.recurringId,
    createdAt: 0,
    updatedAt: 0,
    deletedAt: p.deletedAt ?? null,
    deviceId: "d",
  };
}
const rule = (p: Partial<RecurringExpense> & { id: string; amount: number; category: string }): RecurringExpense => ({
  day: 5,
  remark: p.id,
  frequency: "monthly",
  active: true,
  createdAt: Date.UTC(2026, 0, 1),
  ...p,
});

describe("essentials", () => {
  it("defaults plus the categories fixed costs pay into, except the chosen kinds", () => {
    const s = effectiveEssentials(undefined, [
      rule({ id: "r", amount: 18000, category: "rent-1" }),
      rule({ id: "n", amount: 649, category: "subscriptions" }),
      rule({ id: "p", amount: 1, category: "gym-1", active: false }),
    ]);
    expect([...s].sort()).toEqual([...DEFAULT_ESSENTIALS, "rent-1"].sort());
  });
  it("a saved list is the list, even an empty one", () => {
    expect([...effectiveEssentials([], [rule({ id: "r", amount: 1, category: "rent-1" })])]).toEqual([]);
    expect(toggleEssential(new Set(["groceries"]), "eat-out")).toEqual(["eat-out", "groceries"]);
    expect(toggleEssential(new Set(["groceries"]), "groceries")).toEqual([]);
  });
  it("splits a month and ranks each side", () => {
    const list = [
      e({ amount: 18000, day: 5, category: "rent-1", recurringId: "r" }),
      e({ amount: 2240, day: 4, category: "groceries" }),
      e({ amount: 6400, day: 9, category: "shopping" }),
      e({ amount: 5960, day: 10, category: "eat-out" }),
      e({ amount: 649, day: 22, category: "subscriptions", recurringId: "n" }),
      e({ amount: 100, day: 1, category: "eat-out", deletedAt: 5 }),
      e({ amount: 999, day: 1, month: 11, category: "eat-out" }),
    ];
    const s = splitHadChose(list, 12, 2026, new Set(["rent-1", "groceries"]));
    expect(s.hadTo).toBe(20240);
    expect(s.choseTo).toBe(13009);
    expect(s.total).toBe(33249);
    expect(s.chose.map((c) => c.category)).toEqual(["shopping", "eat-out", "subscriptions"]);
  });
  it("says a share the way a person would", () => {
    expect(shareInWords(0)).toBe("none");
    expect(shareInWords(0.31)).toBe("just under a third");
    expect(shareInWords(0.25)).toBe("a quarter");
    expect(shareInWords(0.52)).toBe("just over half");
    expect(shareInWords(0.99)).toBe("nearly all");
  });
});

describe("recurring year", () => {
  const net = rule({ id: "net", amount: 999, category: "internet" });
  const history = [
    e({ amount: 849, day: 20, month: 1, recurringId: "net" }),
    e({ amount: 849, day: 20, month: 3, recurringId: "net" }),
    e({ amount: 999, day: 20, month: 4, recurringId: "net" }),
    e({ amount: 999, day: 20, month: 5, recurringId: "net" }),
  ];
  it("finds the rise from the prices actually logged", () => {
    expect(findPriceRise(net, history)).toEqual({ from: 849, to: 999, month: 4, year: 2026, pct: 18, perYear: 1800 });
  });
  it("forgets a rise that came back down", () => {
    expect(findPriceRise(net, [...history, e({ amount: 849, day: 20, month: 6, recurringId: "net" })])).toBeNull();
  });
  it("totals a year at each rule's own frequency, dearest first", () => {
    const y = recurringYear(
      [net, rule({ id: "ins", amount: 12000, category: "x", frequency: "annual" }), rule({ id: "rent", amount: 18000, category: "r" }), rule({ id: "off", amount: 5, category: "x", active: false })],
      history,
    );
    expect(y.rows.map((r) => [r.rule.id, r.perYear])).toEqual([["rent", 216000], ["ins", 12000], ["net", 11988]]);
    expect(y.perYear).toBe(239988);
    expect(y.risen).toBe(1);
    expect(y.riseCostPerYear).toBe(1800);
  });
});

describe("month close", () => {
  it("a month that held, and the run behind it", () => {
    const list = [e({ amount: 40000, day: 3 })];
    const c = closeMonth(list, { month: 12, year: 2026, budget: 48000, spent: 40000, count: 1 }, [
      { month: 11, year: 2026, budget: 48000, spent: 47000, count: 30 },
      { month: 10, year: 2026, budget: 48000, spent: 46000, count: 30 },
      { month: 9, year: 2026, budget: 48000, spent: 52000, count: 30 },
    ]);
    expect(c).toMatchObject({ held: true, diff: 8000, heldRun: 3, name: "December", worstWeekStart: null });
    expect(closeLine(c)).toBe("spare, and the third month running");
    expect(c.daysInside).toBe(30); // the 3rd went over its share, the rest did not
  });
  it("a month that didn't, and the week that did it", () => {
    const list = [e({ amount: 9000, day: 3, month: 9 }), e({ amount: 8000, day: 6, month: 9 }), e({ amount: 1000, day: 20, month: 9 })];
    const c = closeMonth(list, { month: 9, year: 2026, budget: 13820, spent: 18000, count: 3 });
    expect(c).toMatchObject({ held: false, diff: -4180, heldRun: 0, worstWeekStart: 1 });
    expect(c.worstWeekShare).toBeCloseTo(17000 / 18000);
    expect(closeLine(c)).toBe("over, mostly across one week");
  });
  it("the worst week of an empty month is none", () => {
    expect(worstWeek([], 2, 2026)).toBeNull();
  });
  it("ordinals", () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "23rd"]);
  });
});

describe("year review", () => {
  it("counts days written by hand, the longest run, and finished months only", () => {
    const list = [
      e({ amount: 100, day: 30, month: 1 }),
      e({ amount: 100, day: 31, month: 1 }),
      e({ amount: 100, day: 1, month: 2 }),
      e({ amount: 100, day: 1, month: 2 }), // same day, counted once
      e({ amount: 18000, day: 5, month: 2, recurringId: "r" }), // the app's, not theirs
      e({ amount: 70000, day: 9, month: 3 }),
      e({ amount: 500, day: 1, month: 12 }),
    ];
    const r = reviewYear(list, 2026, () => 50000, new Date(2026, 11, 12));
    expect(r.daysWritten).toBe(5);
    expect(r.longestRun).toBe(3);
    expect(r.monthsCounted).toBe(3); // Jan, Feb, Mar: logged and finished; Dec is not finished
    expect(r.monthsHeld).toBe(2);
    expect(r.leftOver).toBe(49800 + 31800 - 20000);
    expect(r.months[2].days[8]).toBe("over");
    expect(r.months[11].days[0]).toBe("under");
    expect(r.months[11].days[20]).toBe("none");
  });
});

describe("wishlist", () => {
  const now = new Date(2026, 11, 11, 12);
  const month = [e({ amount: 15000, day: 2 }), e({ amount: 4000, day: 6 })];
  const forecast = forecastMonth({ expenses: month, recurring: [], month: 12, year: 2026, now });
  const spine = getMonthSpine(48000, forecast.spent, forecast.committedToCome, forecast.remainingDays);
  const ctx = { spine, forecast, month: 12, year: 2026, typicalMonthlySurplus: 9000 };

  it("folds each wish and sorts what is yours today first", () => {
    const small = makeWish("Headphones", 2500, "a", 1)!;
    const big = makeWish("Phone", 18000, "b", 2)!;
    const huge = makeWish("Laptop", 90000, "c", 3)!;
    const v = sortVerdicts([huge, big, small].map((w) => judgeWish(w, ctx)));
    expect(v.map((x) => [x.item.name, x.fold])).toEqual([
      ["Headphones", "go"],
      ["Phone", "wait"],
      ["Laptop", "over"],
    ]);
    expect(v[2].answer.affordableFrom).not.toBeNull();
  });
  it("cleans what was typed and refuses what is not a wish", () => {
    expect(makeWish("  New   shoes ", 2999.999, "x", 5)).toEqual({ id: "x", name: "New shoes", amount: 3000, addedAt: 5 });
    expect(makeWish("", 10, "x", 5)).toBeNull();
    expect(makeWish("x", 0, "x", 5)).toBeNull();
    expect(makeWish("x", 2e7, "x", 5)).toBeNull();
  });
  it("an ordinary month's surplus, from months that were logged", () => {
    expect(typicalMonthlySurplus([])).toBeUndefined();
    expect(typicalMonthlySurplus([{ budget: 50000, total: 45000, count: 3 }, { budget: 50000, total: 51000, count: 2 }, { budget: 50000, total: 0, count: 0 }])).toBe(2000);
  });
  it("names a month plainly when it is within the year ahead", () => {
    expect(monthName({ month: 2, year: 2027 }, now)).toBe("February");
    expect(monthName({ month: 2, year: 2028 }, now)).toBe("February 2028");
  });
});

describe("verdict words", () => {
  const { verdictWords } = jest.requireActual("@/lib/wishlist") as typeof import("@/lib/wishlist");
  const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  const base = {
    verdict: "tight" as const, amount: 18000, headroom: 21100, headroomAfter: 3100, freePerDay: 1055, freePerDayAfter: 155,
    usualPerDay: 699, comfortableToday: 7120, overBy: 0, daysOfSpending: 25.8, expectedSurplus: 7000, waitMonths: 2,
    affordableFrom: { month: 2, year: 2027 },
  };
  it("not yet: the day after, and when", () => {
    expect(verdictWords("wait", base, money, 20, new Date(2026, 11, 11))).toEqual({
      stamp: "NOT YET",
      sentence: "It fits, but it takes the rest of the month with it.",
      rows: [["You would be left with", "₹155 a day"], ["Comfortable from", "February"]],
    });
  });
  it("no room: how far over, and says so when no month is in sight", () => {
    const w = verdictWords("over", { ...base, verdict: "over", overBy: 4000, affordableFrom: null }, money, 20);
    expect(w.stamp).toBe("NO ROOM");
    expect(w.sentence).toBe("It would put the month ₹4,000 over.");
    expect(w.rows[1][1]).toMatch(/^not yet/);
  });
  it("in a first month the pace row says it is today's number", () => {
    const w = verdictWords("go", { ...base, usualPerDay: 1900, paceIsNumber: true }, money, 20);
    expect(w.rows[1]).toEqual(["Your number today", "₹1,900 a day"]);
    expect(verdictWords("go", base, money, 20).rows[1][0]).toBe("Your usual pace");
  });
  it("on the last day it speaks in money, not per day", () => {
    expect(verdictWords("go", base, money, 0).rows[0]).toEqual(["You would have left", "₹3,100"]);
  });
});

describe("month card data", () => {
  const { monthCardData } = jest.requireActual("@/lib/monthClose") as typeof import("@/lib/monthClose");
  it("reads the run of held months and the first year from the whole ledger", () => {
    const all = [
      e({ amount: 100, day: 2, month: 10, year: 2025 }),
      e({ amount: 40000, day: 3, month: 10, year: 2026 }),
      e({ amount: 40000, day: 3, month: 11, year: 2026 }),
      e({ amount: 4000, day: 9, month: 12, year: 2026 }),
    ];
    const d = monthCardData(all, 12, 2026, () => 45000);
    expect(d.close.heldRun).toBe(3);
    expect(d.since).toBe(2025);
    expect(d.days).toHaveLength(31);
    expect(d.days[8]).toBe("over");
    expect(d.days[0]).toBe("none");
  });
});
