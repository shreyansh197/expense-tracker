import { nextRolloverHistory, resolveMonthBudgetFor, startMonthCredit, startShare } from "@/lib/onboarding";
import { getMonthlyTotal } from "@/lib/calculations";
import { getPlannedByDay, getPlannedTotal } from "@/lib/dayLedger";
import { buildMonthPicture, composeMorning, resolveMonthBudget } from "@/lib/notificationDigest";
import { monthCardData } from "@/lib/monthClose";
import { reviewYear } from "@/lib/yearReview";
import { sumMoney, subMoney } from "@/lib/money";
import type { Expense, RecurringExpense } from "@/types";

// The audit's account: ₹60,000 comes in, a ₹12,000 EMI on the 20th, and the
// app was started on 18 December 2026. Its estimate for 1–17 December is
// (60,000 − 12,000) × 17 ÷ 31 = ₹26,322.58, so December's own figure is
// 60,000 − 26,322.58 = ₹33,677.42, kept with the marker "start:2026-12-18:3367742".
const SALARY = 60000;
const ESTIMATE = 26322.58;
const START_BUDGET = 33677.42;
const emi = { id: "emi", amount: 12000, category: "bills", active: true, frequency: "monthly", day: 20, remark: "EMI", createdAt: 0 } as unknown as RecurringExpense;
const MARKERS = ["setup:due", "start:2026-12-18:3367742"];

let n = 0;
function spend(day: number, amount: number, extra: Partial<Expense> = {}, month = 12, year = 2026): Expense {
  n += 1;
  return { id: `e${n}`, category: "food", amount, day, month, year, createdAt: 0, updatedAt: 0, deletedAt: null, deviceId: "d", ...extra };
}

function settings(over: Record<string, unknown> = {}) {
  return {
    salary: SALARY,
    monthlyBudgets: { "2026-12": START_BUDGET } as Record<string, number>,
    rolloverEnabled: false,
    rolloverHistory: {} as Record<string, number>,
    dismissedRecurringSuggestions: MARKERS,
    ...over,
  };
}

/** Today's headline as useHomeLedger works it out, from the shared functions only. */
function headline(expenses: Expense[], s: ReturnType<typeof settings>, today: number) {
  const budget = resolveMonthBudgetFor(s, 12, 2026, expenses);
  const spent = getMonthlyTotal(expenses, 12, 2026);
  const toCome = sumMoney(Array.from(getPlannedByDay([emi], expenses, 12, 2026, today).values()).map((i) => getPlannedTotal(i)));
  const free = subMoney(subMoney(budget, spent), toCome);
  const daysCounted = 31 - today + 1;
  return { budget, spent, toCome, free, perDay: Math.floor(free / daysCounted), daysCounted };
}

/** The receipt as HomeScreen lays it out: comes in − unlogged estimate − spent − still to come. */
function receipt(expenses: Expense[], s: ReturnType<typeof settings>, today: number) {
  const c = startMonthCredit(s.dismissedRecurringSuggestions, s.salary, expenses, 12, 2026);
  const h = headline(expenses, s, today);
  const free = subMoney(subMoney(subMoney(s.salary, c.unlogged), h.spent), h.toCome);
  return { ...c, free, perDay: Math.floor(free / h.daysCounted) };
}

describe("the estimate and the marker agree", () => {
  test("the stored figure is income less startShare's estimate", () => {
    const s = startShare({ income: SALARY, rules: [emi], now: new Date(2026, 11, 18) });
    expect(s.usedBefore).toBe(ESTIMATE);
    expect(s.budget).toBe(START_BUDGET);
  });
});

describe("startMonthCredit: days before sign-up count once", () => {
  test("1. logged below the estimate: the logged amount is credited back", () => {
    const ex = [spend(2, 5125), spend(5, 2512), spend(9, 12781)]; // ₹20,418, all before the 18th
    const c = startMonthCredit(MARKERS, SALARY, ex, 12, 2026);
    expect(c.usedBefore).toBe(ESTIMATE);
    expect(c.logged).toBe(20418);
    expect(c.credit).toBe(20418);
    expect(c.unlogged).toBe(5904.58);
    expect(resolveMonthBudgetFor(settings(), 12, 2026, ex)).toBe(54095.42);
  });

  test("2. logged equal to the estimate: the whole estimate is credited, nothing unlogged", () => {
    const ex = [spend(3, 20000), spend(10, 6322.58)];
    const c = startMonthCredit(MARKERS, SALARY, ex, 12, 2026);
    expect(c.credit).toBe(ESTIMATE);
    expect(c.unlogged).toBe(0);
    expect(resolveMonthBudgetFor(settings(), 12, 2026, ex)).toBe(SALARY);
  });

  test("3. logged above the estimate: credit stops at the estimate, the excess still counts", () => {
    const ex = [spend(4, 30000)];
    const c = startMonthCredit(MARKERS, SALARY, ex, 12, 2026);
    expect(c.logged).toBe(30000);
    expect(c.credit).toBe(ESTIMATE);
    expect(c.unlogged).toBe(0);
    const h = headline(ex, settings(), 19);
    expect(h.free).toBe(18000); // 60,000 − 30,000 logged − 12,000 EMI to come
  });

  test("no spends before sign-up: nothing changes", () => {
    const ex = [spend(18, 240), spend(19, 500)];
    expect(startMonthCredit(MARKERS, SALARY, ex, 12, 2026).credit).toBe(0);
    expect(resolveMonthBudgetFor(settings(), 12, 2026, ex)).toBe(resolveMonthBudget(settings(), 12, 2026));
  });

  test("bills the app logged itself, deleted entries and other months are not credited", () => {
    const ex = [
      spend(1, 17000, { isRecurring: true, recurringId: "rent" }),
      spend(2, 9000, { recurringId: "sip" }),
      spend(3, 4000, { deletedAt: 1 }),
      spend(5, 3000, {}, 11),
      spend(6, 1000),
    ];
    expect(startMonthCredit(MARKERS, SALARY, ex, 12, 2026).logged).toBe(1000);
  });

  test("no marker (a figure set by hand) or another month: no credit", () => {
    const ex = [spend(2, 5000)];
    expect(startMonthCredit(["setup:due"], SALARY, ex, 12, 2026).credit).toBe(0);
    expect(startMonthCredit(MARKERS, SALARY, [spend(2, 5000, {}, 1, 2027)], 1, 2027).credit).toBe(0);
    expect(startMonthCredit(MARKERS, 0, ex, 12, 2026).credit).toBe(0);
  });

  test("the audit scenario: ₹96 a day becomes ₹1,667 on 19 December", () => {
    const ex = [spend(2, 5125), spend(5, 2512), spend(9, 12781)];
    const before = Math.floor(subMoney(subMoney(START_BUDGET, 20418), 12000) / 13);
    expect(before).toBe(96);
    expect(headline(ex, settings(), 19).perDay).toBe(1667);
  });
});

describe("4. rollover on and off", () => {
  const ex = [spend(2, 5125), spend(5, 2512), spend(9, 12781)];
  test("rollover off: November's carry is ignored, the credit still applies", () => {
    const s = settings({ rolloverEnabled: false, rolloverHistory: { "2026-11": 5000 } });
    expect(resolveMonthBudgetFor(s, 12, 2026, ex)).toBe(54095.42);
  });
  test("rollover on: November's carry and the credit both apply", () => {
    const s = settings({ rolloverEnabled: true, rolloverHistory: { "2026-11": 5000 } });
    expect(resolveMonthBudgetFor(s, 12, 2026, ex)).toBe(59095.42);
  });
  test("December's leftover, worked out in January, counts the days before sign-up once", () => {
    const rows = [...ex, spend(20, 12000, { isRecurring: true, recurringId: "emi" }), spend(24, 5000)];
    const out = nextRolloverHistory({}, [{ key: "2026-12", month: 12, year: 2026, rows }], settings({ rolloverEnabled: true }));
    // 33,677.42 + 20,418 credit − 37,418 spent = 16,677.42 (before the fix: −3,740.58)
    expect(out.history["2026-12"]).toBe(16677.42);
    expect(out.changed).toBe(true);
  });
  test("a month with no start marker works out exactly as before", () => {
    const rows = [spend(3, 40000, {}, 11)];
    const out = nextRolloverHistory({}, [{ key: "2026-11", month: 11, year: 2026, rows }], settings({ rolloverEnabled: true }));
    expect(out.history["2026-11"]).toBe(20000);
  });
});

describe("5. saved rollover balances stay as they are", () => {
  test("a month already in the history is not recomputed", () => {
    const rows = [spend(2, 5125), spend(24, 5000)];
    const saved = { "2026-12": -3740.58, "2026-11": 20000 };
    const out = nextRolloverHistory(saved, [{ key: "2026-12", month: 12, year: 2026, rows }], settings({ rolloverEnabled: true }));
    expect(out.history).toEqual(saved);
    expect(out.changed).toBe(false);
  });
  test("months with no entries and months with no budget are skipped", () => {
    const out = nextRolloverHistory({}, [{ key: "2026-10", month: 10, year: 2026, rows: [] }], settings({ rolloverEnabled: true }));
    expect(out.changed).toBe(false);
    const none = nextRolloverHistory({}, [{ key: "2026-10", month: 10, year: 2026, rows: [spend(1, 10, {}, 10)] }], settings({ salary: 0, monthlyBudgets: {} }));
    expect(none.changed).toBe(false);
  });
});

describe("6. the receipt adds up to the headline", () => {
  const cases: Array<[string, Expense[]]> = [
    ["below the estimate", [spend(2, 5125), spend(5, 2512), spend(9, 12781), spend(19, 240)]],
    ["equal to the estimate", [spend(3, 20000), spend(10, 6322.58)]],
    ["above the estimate", [spend(4, 30000), spend(18, 700)]],
    ["nothing before sign-up", [spend(18, 1200)]],
    ["after the EMI is logged", [spend(2, 5125), spend(20, 12000, { isRecurring: true, recurringId: "emi" })]],
  ];
  test.each(cases)("%s", (_name, ex) => {
    for (const today of [18, 19, 21, 31]) {
      const h = headline(ex, settings(), today);
      const r = receipt(ex, settings(), today);
      expect(r.free).toBe(h.free);
      expect(r.perDay).toBe(h.perDay);
    }
  });
});

describe("every screen that judges the start month uses the same budget", () => {
  // 1–17 Dec logged (₹20,418), the EMI logged on the 20th, ₹5,000 more by the 31st.
  const all = [
    spend(2, 5125), spend(5, 2512), spend(9, 12781),
    spend(20, 12000, { isRecurring: true, recurringId: "emi" }),
    spend(24, 5000),
  ];
  const s = settings();
  const budgetFor = (m: number, y: number) => resolveMonthBudgetFor(s, m, y, all);

  test("Month close card (MonthCard → monthCardData): December held, ₹16,677.42 spare", () => {
    const card = monthCardData(all, 12, 2026, budgetFor);
    expect(card.close.budget).toBe(54095.42);
    expect(card.close.spent).toBe(37418);
    expect(card.close.held).toBe(true);
  });

  test("Year (YearCard → reviewYear): December is under, not over", () => {
    const year = reviewYear(all, 2026, (m) => resolveMonthBudgetFor(s, m, 2026, all), new Date(2027, 0, 2));
    const dec = year.months.find((m) => m.month === 12)!;
    expect(dec.budget).toBe(54095.42);
    expect(dec.diff).toBe(16677.42);
  });

  test("Wishlist slip (WishSlip): last month's leftover to offer", () => {
    // WishSlip: max(0, budget − what the month spent), rollover off.
    const leftover = Math.max(0, subMoney(resolveMonthBudgetFor(s, 12, 2026, all), sumMoney(all.map((e) => e.amount))));
    expect(leftover).toBe(16677.42);
  });

  test("Morning push (push/send → buildMonthPicture → composeMorning) says ₹1,667 on 19 December", () => {
    const ex = [spend(2, 5125), spend(5, 2512), spend(9, 12781)];
    const now = new Date(2026, 11, 19, 8, 0);
    const picture = buildMonthPicture({ expenses: ex, recurring: [emi], budget: resolveMonthBudgetFor(s, 12, 2026, ex), month: 12, year: 2026, now });
    expect(Math.floor(picture.spine.freePerDay)).toBe(headline(ex, s, 19).perDay);
    const push = composeMorning(picture, now, "INR");
    expect(push?.title).toContain("1,667");
  });
});
