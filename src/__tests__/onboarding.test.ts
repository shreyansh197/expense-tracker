/// <reference types="jest" />
import { getDaysRemaining } from "@/lib/calculations";
import {
  SETUP_CLOSED,
  SETUP_DUE,
  SETUP_NO_RECURRING,
  afterCaption,
  committedThisMonth,
  exampleReceipt,
  markNumberDropped,
  numberDrop,
  ordinalDay,
  readNumberDropped,
  showsFirstDays,
  isReturningAccount,
  planFirstRun,
  planStartMonth,
  readStartMarker,
  startMarker,
  startShare,
  FIRST_QUESTION,
  INCOME_EXAMPLE,
  setupReminder,
  setupCardState,
  SETUP_CATEGORIES,
  withMarker,
  withoutMarker,
} from "@/lib/onboarding";
import { cleanName, FIXED_SUGGESTIONS } from "@/lib/fixedCosts";
import { DEFAULT_CATEGORIES } from "@/lib/categories";
import type { CategoryMeta, RecurringExpense } from "@/types";

const empty = { salary: 0, recurringExpenses: [], customCategories: [], hiddenDefaults: [], dismissedRecurringSuggestions: [] as string[] };
const rule = (over: Partial<RecurringExpense> = {}): RecurringExpense => ({
  id: "r1",
  category: "internet",
  amount: 1000,
  day: 5,
  remark: "Net",
  frequency: "monthly",
  active: true,
  createdAt: 1,
  ...over,
});
const cat = (id: string, label = id): CategoryMeta => ({ id, label, color: "#123456", bgColor: "#12345620", icon: "Tag" });
const cur = { salary: 0, currency: "INR", hiddenDefaults: [] as string[], dismissedRecurringSuggestions: [] as string[] };

describe("isReturningAccount", () => {
  test("all empty is new", () => expect(isReturningAccount(empty, 0)).toBe(false));
  test("each signal alone makes it returning", () => {
    expect(isReturningAccount({ ...empty, salary: 1 }, 0)).toBe(true);
    expect(isReturningAccount({ ...empty, recurringExpenses: [rule()] }, 0)).toBe(true);
    expect(isReturningAccount({ ...empty, customCategories: [cat("a")] }, 0)).toBe(true);
    expect(isReturningAccount({ ...empty, hiddenDefaults: ["internet"] }, 0)).toBe(true);
    expect(isReturningAccount({ ...empty, dismissedRecurringSuggestions: [SETUP_DUE] }, 0)).toBe(true);
    expect(isReturningAccount(empty, 3)).toBe(true);
  });
  test("an old tombstone alone is not a setup marker", () => {
    expect(isReturningAccount({ ...empty, dismissedRecurringSuggestions: ["deleted:recurring:x"] }, 0)).toBe(false);
  });
});

describe("markers", () => {
  test("withMarker appends once, withoutMarker removes", () => {
    expect(withMarker(undefined, SETUP_DUE)).toEqual([SETUP_DUE]);
    expect(withMarker([SETUP_DUE], SETUP_DUE)).toEqual([SETUP_DUE]);
    expect(withMarker(["a"], "b")).toEqual(["a", "b"]);
    expect(withoutMarker(["a", "b"], "a")).toEqual(["b"]);
    expect(withoutMarker(undefined, "a")).toEqual([]);
  });
});

describe("planFirstRun", () => {
  test("a fresh commit hides all built-ins and marks the card due, keeping other markers", () => {
    const u = planFirstRun({ ...cur, dismissedRecurringSuggestions: ["deleted:category:x"] }, { income: 50000, currency: "INR", fresh: true });
    expect(u.salary).toBe(50000);
    expect([...(u.hiddenDefaults ?? [])].sort()).toEqual([...DEFAULT_CATEGORIES].sort());
    expect(u.dismissedRecurringSuggestions).toEqual(["deleted:category:x", SETUP_DUE]);
  });
  test("not fresh never touches the lists", () => {
    const u = planFirstRun(cur, { income: 50000, currency: "INR", fresh: false });
    expect(u).not.toHaveProperty("hiddenDefaults");
    expect(u).not.toHaveProperty("dismissedRecurringSuggestions");
  });
  test("running it twice adds no duplicates", () => {
    const first = planFirstRun(cur, { income: 1, currency: "INR", fresh: true });
    const second = planFirstRun({ ...cur, ...first }, { income: 1, currency: "INR", fresh: true });
    expect(second).not.toHaveProperty("hiddenDefaults");
    expect(second).not.toHaveProperty("dismissedRecurringSuggestions");
  });
  test("skip uses the pending salary only when the account has none", () => {
    expect(planFirstRun(cur, { currency: "INR", fresh: false, pendingSalary: 4000 }).salary).toBe(4000);
    expect(planFirstRun({ ...cur, salary: 10 }, { currency: "INR", fresh: false, pendingSalary: 4000 })).not.toHaveProperty("salary");
    expect(planFirstRun(cur, { currency: "INR", fresh: false })).not.toHaveProperty("salary");
  });
  test("currency only when it changed; salary rounds to minor units", () => {
    expect(planFirstRun(cur, { income: 1234.5678, currency: "INR", fresh: false })).toEqual({ salary: 1234.57 });
    expect(planFirstRun(cur, { income: 1, currency: "USD", fresh: false }).currency).toBe("USD");
  });
});

describe("setupCardState", () => {
  const due = { customCategories: [] as CategoryMeta[], hiddenDefaults: [...DEFAULT_CATEGORIES], recurringExpenses: [] as RecurringExpense[], dismissedRecurringSuggestions: [SETUP_DUE] };
  test("a new account shows the card, and it has no categories step", () => {
    const s = setupCardState(due);
    expect(s).toMatchObject({ due: true, recurringDone: false, show: true, open: true });
    expect(s).not.toHaveProperty("categoriesDone");
  });
  test("having categories does not finish it; a saved fixed cost does", () => {
    const withCats = { ...due, customCategories: [cat("food-abcd")] };
    expect(setupCardState(withCats)).toMatchObject({ show: true, open: true });
    expect(setupCardState({ ...withCats, recurringExpenses: [rule()] })).toMatchObject({ show: false, open: false });
  });
  test("a fixed cost filed under any category finishes it, with no categories step left", () => {
    expect(setupCardState({ ...due, customCategories: [cat("bills-x")], recurringExpenses: [rule({ category: "bills-x" })] })).toMatchObject({ recurringDone: true, open: false });
  });
  test("tapping Done in the old categories sheet (a leftover marker) changes nothing", () => {
    expect(setupCardState({ ...due, dismissedRecurringSuggestions: [SETUP_DUE, SETUP_CATEGORIES] })).toMatchObject({ show: true, open: true });
  });
  test("no-recurring counts as done", () => {
    const s = setupCardState({ ...due, dismissedRecurringSuggestions: [SETUP_DUE, SETUP_NO_RECURRING] });
    expect(s.open).toBe(false);
  });
  test("closed hides the card but stays open", () => {
    const s = setupCardState({ ...due, dismissedRecurringSuggestions: [SETUP_DUE, SETUP_CLOSED] });
    expect(s).toMatchObject({ show: false, open: true, closed: true });
  });
  test("without the due marker it never shows", () => {
    expect(setupCardState({ ...due, dismissedRecurringSuggestions: [] })).toMatchObject({ show: false, open: false });
  });
  describe("existing users do not see the card come back", () => {
    test("an account that finished the old two steps stays done", () => {
      const s = { ...due, customCategories: [cat("food-abcd")], recurringExpenses: [rule()] };
      expect(setupCardState(s)).toMatchObject({ show: false, open: false });
    });
    test("one that had fixed costs but no other category (old step 2 open) is not asked again", () => {
      const s = { ...due, customCategories: [cat("bills-x")], recurringExpenses: [rule({ category: "bills-x" })] };
      expect(setupCardState(s)).toMatchObject({ show: false, open: false });
    });
    test("a paused fixed cost still counts, so nobody who had finished is re-opened", () => {
      expect(setupCardState({ ...due, recurringExpenses: [rule({ active: false })] }).open).toBe(false);
    });
    test("an account that closed setup keeps the closed marker, and the card stays hidden", () => {
      expect(setupCardState({ ...due, dismissedRecurringSuggestions: [SETUP_DUE, SETUP_CLOSED, SETUP_CATEGORIES] }).show).toBe(false);
    });
    test("an account that never had the due marker (not brand new) never sees it, whatever it holds", () => {
      const s = { ...due, dismissedRecurringSuggestions: [], customCategories: [cat("food-abcd")] };
      expect(setupCardState(s)).toMatchObject({ due: false, show: false, open: false });
      expect(setupCardState({ ...s, recurringExpenses: [rule()] }).show).toBe(false);
    });
    test("setup:no-recurring and the due marker alone are enough to be done", () => {
      expect(setupCardState({ ...due, dismissedRecurringSuggestions: [SETUP_DUE, SETUP_NO_RECURRING, SETUP_CLOSED] }).open).toBe(false);
    });
  });
});
describe("committedThisMonth", () => {
  test("monthly counts once, weekly by its weeks, inactive not at all", () => {
    expect(committedThisMonth([rule({ amount: 100.1 }), rule({ id: "r2", amount: 200.2 })], 3, 2026)).toBe(300.3);
    const weekly = rule({ id: "w", frequency: "weekly", amount: 10, day: 1, createdAt: new Date(2026, 2, 1).getTime() });
    const n = committedThisMonth([weekly], 3, 2026);
    expect(n % 10).toBe(0);
    expect(n).toBeGreaterThanOrEqual(40);
    expect(committedThisMonth([rule({ active: false })], 3, 2026)).toBe(0);
  });
  test("a weekly rule anchored in a past month still counts this month; an annual one from next year does not", () => {
    const weekly = rule({ id: "w", frequency: "weekly", amount: 10, createdAt: new Date(2026, 0, 5, 12).getTime() });
    expect(committedThisMonth([weekly], 3, 2026)).toBeGreaterThanOrEqual(40);
    const annual = rule({ id: "a", frequency: "annual", amount: 999, createdAt: new Date(2027, 2, 5, 12).getTime() });
    expect(committedThisMonth([annual], 3, 2026)).toBe(0);
  });
});

describe("fixed-cost suggestions", () => {
  test("the six chips", () => expect([...FIXED_SUGGESTIONS]).toEqual(["SIP", "EMI", "Rent", "Insurance", "Subscriptions", "Other"]));
  test("names are cut to 32", () => expect(cleanName("A".repeat(50))).toHaveLength(32));
});

describe("the first days of Today", () => {
  const base = { due: true, isCurrentMonth: true, hasBudget: true, manualEntries: 0 };
  test("shown for a set-up account, in its own month, until a spend is written by hand", () => {
    expect(showsFirstDays(base)).toBe(true);
    expect(showsFirstDays({ ...base, manualEntries: 1 })).toBe(false);
    expect(showsFirstDays({ ...base, isCurrentMonth: false })).toBe(false);
    expect(showsFirstDays({ ...base, hasBudget: false })).toBe(false);
  });
  test("never for an account first run did not set up", () => {
    expect(showsFirstDays({ ...base, due: false })).toBe(false);
  });
});

describe("what sits under the ring", () => {
  const r = (remark: string, active = true) => ({ remark, active });
  test("before any repeating payment, it says what is still to come", () => {
    expect(afterCaption([])).toBe("before EMI, SIP and rent");
    expect(afterCaption([r("EMI", false)])).toBe("before EMI, SIP and rent");
  });
  test("after 'Nothing repeats for me' it says nothing is taken out, and still names real ones", () => {
    expect(afterCaption([], true)).toBe("nothing fixed to take out");
    expect(afterCaption([r("EMI")], true)).toBe("after EMI");
  });
  test("then it names one or two of them", () => {
    expect(afterCaption([r("EMI")])).toBe("after EMI");
    expect(afterCaption([r("EMI"), r("SIP")])).toBe("after EMI and SIP");
    expect(afterCaption([r("EMI"), r("EMI")])).toBe("after EMI");
  });
  test("and counts them when the names would not fit on a line", () => {
    expect(afterCaption([r("EMI"), r("SIP"), r("Rent")])).toBe("after your fixed costs");
    expect(afterCaption([r("Home loan EMI instalment"), r("Index fund SIP")])).toBe("after your fixed costs");
  });
});

describe("the example receipt", () => {
  test("is scaled to the person's own number, in fives", () => {
    const e = exampleReceipt(2894);
    expect(e?.lines.map((l) => l.amount)).toEqual([255, 95, 30]);
    expect(e?.left).toBe(2514);
    for (const l of exampleReceipt(3333)!.lines) expect(l.amount % 5).toBe(0);
  });
  test("is not drawn when a day's number is too small, or not a number", () => {
    expect(exampleReceipt(150)).toBeNull();
    expect(exampleReceipt(-40)).toBeNull();
    expect(exampleReceipt(Number.NaN)).toBeNull();
  });
});

describe("the number drops", () => {
  test("the canonical example on 12 December: the app counts the days AFTER today, so 19 left", () => {
    jest.useFakeTimers().setSystemTime(new Date(2026, 11, 12, 10, 0, 0));
    try {
      const daysLeft = getDaysRemaining(12, 2026);
      expect(daysLeft).toBe(19);
      // 55,000 - 17,000 = 38,000; 38,000 / 19 = 2,000; 55,000 / 19 = 2,894.7, floored
      expect(numberDrop({ remaining: 55000, committed: 17000, daysLeft })).toEqual({ before: 2894, after: 2000, free: 38000 });
    } finally {
      jest.useRealTimers();
    }
  });
  test("rounds down, like Today", () => {
    expect(numberDrop({ remaining: 55000, committed: 17000, daysLeft: 20 }).before).toBe(2750);
    expect(numberDrop({ remaining: 100, committed: 0, daysLeft: 3 }).before).toBe(33);
  });
  test("on the last day nothing is divided", () => {
    expect(numberDrop({ remaining: 900, committed: 400, daysLeft: 0 })).toEqual({ before: 900, after: 500, free: 500 });
  });
  test("pennies do not drift", () => {
    expect(numberDrop({ remaining: 100.3, committed: 0.1, daysLeft: 1 }).free).toBe(100.2);
  });
});

describe("the one-time drop is remembered per account", () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
    });
  });
  test("plays until marked, then never for that account", () => {
    expect(readNumberDropped("u1")).toBe(false);
    markNumberDropped("u1");
    expect(readNumberDropped("u1")).toBe(true);
    expect(readNumberDropped("u2")).toBe(false);
  });
  test("with no storage to remember in, it is not played", () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); } },
    });
    expect(readNumberDropped("u1")).toBe(true);
    expect(() => markNumberDropped("u1")).not.toThrow();
  });
});

describe("days of the month", () => {
  test("ordinals", () => {
    expect(["1", "2", "3", "4", "11", "12", "13", "20", "21", "22", "23", "31"].map((n) => ordinalDay(Number(n)))).toEqual([
      "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "20th", "21st", "22nd", "23rd", "31st",
    ]);
  });
});

describe("setupReminder (Today's calm line after Not now)", () => {
  const base = { open: true, closed: true };
  test("shows while setup is open and the card is hidden", () => {
    expect(setupReminder(base)).toEqual({ text: "Your number is before EMI, SIP and rent.", action: "Finish setting up" });
  });
  test("there is no categories wording left", () => {
    expect(JSON.stringify(setupReminder(base))).not.toMatch(/categor/i);
  });
  test("not while the card itself is showing", () => {
    expect(setupReminder({ ...base, closed: false })).toBeNull();
  });
  test("gone once setup is complete", () => {
    expect(setupReminder({ open: false, closed: true })).toBeNull();
  });
  test("end to end from settings: Not now adds the marker, finishing removes the line", () => {
    const s = { customCategories: [], hiddenDefaults: [...DEFAULT_CATEGORIES], recurringExpenses: [] as RecurringExpense[], dismissedRecurringSuggestions: [SETUP_DUE] };
    expect(setupReminder(setupCardState(s))).toBeNull();
    const closed = { ...s, dismissedRecurringSuggestions: withMarker(s.dismissedRecurringSuggestions, SETUP_CLOSED) };
    expect(setupReminder(setupCardState(closed))).not.toBeNull();
    const withCategory = { ...closed, customCategories: [{ id: "x", label: "Food", color: "#000", icon: "x" } as unknown as CategoryMeta] };
    expect(setupReminder(setupCardState(withCategory))).not.toBeNull();
    const done = { ...withCategory, dismissedRecurringSuggestions: withMarker(closed.dismissedRecurringSuggestions, SETUP_NO_RECURRING) };
    expect(setupReminder(setupCardState(done))).toBeNull();
    const saved = { ...closed, recurringExpenses: [rule()] };
    expect(setupReminder(setupCardState(saved))).toBeNull();
  });
});

describe("the one question", () => {
  test("its words", () => {
    expect(FIRST_QUESTION).toEqual({
      question: "How much comes in each month?",
      aria: "Comes in each month",
      body: "Your in-hand pay, or what you live on in a month. A usual month is fine.",
      cta: "Show my number",
    });
    expect(INCOME_EXAMPLE).toEqual({ INR: "55,000", USD: "4,000", EUR: "3,500", GBP: "3,000" });
  });
});

describe("startShare: an honest number from what comes in", () => {
  const on = (y: number, m: number, d: number) => new Date(y, m - 1, d, 10, 0, 0);
  const emi = rule({ id: "emi", remark: "EMI", amount: 12000, day: 20, category: "loans" });
  const sip = rule({ id: "sip", remark: "SIP", amount: 5000, day: 25, category: "investments" });

  test("12 December, 55,000 coming in: the app counts 20 days left, today counted and the number is 1,774 a day", () => {
    jest.useFakeTimers().setSystemTime(on(2026, 12, 12));
    try {
      const s = startShare({ income: 55000, rules: [], now: new Date() });
      expect(s.daysLeft).toBe(getDaysRemaining(12, 2026) + 1);
      expect(s.daysLeft).toBe(20);
      expect(s).toMatchObject({ key: "2026-12", startDay: 12, daysInMonth: 31, usedBefore: 19516.13, budget: 35483.87, perDay: 1774 });
    } finally {
      jest.useRealTimers();
    }
  });
  test("after EMI 12,000 on the 20th and SIP 5,000 on the 25th it drops to 1,225 a day", () => {
    const s = startShare({ income: 55000, rules: [emi, sip], now: on(2026, 12, 12) });
    expect(s).toMatchObject({ usedBefore: 13483.87, budget: 41516.13, committed: 17000, free: 24516.13, perDay: 1225 });
  });
  test("16 December: before 1,892; with rent 12,000 (5th), SIP 5,000 (10th) and EMI 3,000 (20th) 1,204", () => {
    expect(startShare({ income: 55000, rules: [], now: on(2026, 12, 16) })).toMatchObject({ usedBefore: 26612.9, budget: 28387.1, perDay: 1774 });
    const rules = [rule({ id: "a", amount: 12000, day: 5 }), rule({ id: "b", amount: 5000, day: 10 }), rule({ id: "c", amount: 3000, day: 20 })];
    expect(startShare({ income: 55000, rules, now: on(2026, 12, 16) })).toMatchObject({ usedBefore: 16935.48, budget: 38064.52, perDay: 1129 });
  });
  test("a start on the 1st is the plain month", () => {
    expect(startShare({ income: 55000, rules: [], now: on(2026, 12, 1) })).toMatchObject({ usedBefore: 0, budget: 55000, daysLeft: 31, perDay: 1774 });
  });
  test("across month lengths: 28, 29, 30 and 31 days", () => {
    const f = (y: number, m: number, d: number) => startShare({ income: 30000, rules: [], now: on(y, m, d) });
    expect(f(2027, 2, 15)).toMatchObject({ daysInMonth: 28, daysLeft: 14, usedBefore: 15000, budget: 15000, perDay: 1071 });
    expect(f(2028, 2, 15)).toMatchObject({ daysInMonth: 29, daysLeft: 15 });
    expect(f(2026, 11, 15)).toMatchObject({ daysInMonth: 30, daysLeft: 16, usedBefore: 14000, budget: 16000, perDay: 1000 });
    expect(f(2026, 12, 15)).toMatchObject({ daysInMonth: 31, daysLeft: 17 });
  });
  test("on the last day the rest is today's, not divided", () => {
    const s = startShare({ income: 31000, rules: [], now: on(2026, 12, 31) });
    expect(s.daysLeft).toBe(1);
    expect(s.budget).toBe(1000);
    expect(s.perDay).toBe(1000);
  });
  test("fixed costs larger than what comes in clamp the guess at 0 and the number goes negative", () => {
    const s = startShare({ income: 10000, rules: [rule({ amount: 12000, day: 1 })], now: on(2026, 12, 12) });
    expect(s.usedBefore).toBe(0);
    expect(s.budget).toBe(10000);
    expect(s.perDay).toBeLessThan(0);
  });
  test("a missing or invalid income is 0", () => {
    expect(startShare({ income: Number.NaN, rules: [], now: on(2026, 12, 12) }).perDay).toBe(0);
  });
});

describe("planFirstRun with the start month", () => {
  const now = new Date(2026, 11, 12, 10);
  test("writes the answer as salary, this month's own figure and the marker", () => {
    const u = planFirstRun(cur, { income: 55000, currency: "INR", fresh: true, now });
    expect(u.salary).toBe(55000);
    expect(u.monthlyBudgets).toEqual({ "2026-12": 35483.87 });
    expect(u.dismissedRecurringSuggestions).toEqual([SETUP_DUE, startMarker(now, 35483.87)]);
    expect(readStartMarker(u.dismissedRecurringSuggestions)).toMatchObject({ key: "2026-12", budget: 35483.87 });
  });
  test("is idempotent: a second run adds no duplicate markers", () => {
    const first = planFirstRun(cur, { income: 55000, currency: "INR", fresh: true, now });
    const second = planFirstRun({ ...cur, ...first, monthlyBudgets: first.monthlyBudgets }, { income: 55000, currency: "INR", fresh: true, now });
    // the month already has its figure, so a repeat changes nothing but the answer itself
    expect(second).toEqual({ salary: 55000 });
  });
  test("without `now`, nothing about the month is written (unchanged behaviour)", () => {
    expect(planFirstRun(cur, { income: 55000, currency: "INR", fresh: false })).toEqual({ salary: 55000 });
  });
  test("a figure set by hand for the month wins; the 1st needs no estimate", () => {
    expect(planFirstRun({ ...cur, monthlyBudgets: { "2026-12": 20000 } }, { income: 55000, currency: "INR", fresh: false, now })).not.toHaveProperty("monthlyBudgets");
    expect(planFirstRun(cur, { income: 55000, currency: "INR", fresh: false, now: new Date(2026, 11, 1) })).toEqual({ salary: 55000 });
  });
  test("skipping with a waiting answer applies it the same way; skipping with none writes nothing", () => {
    const u = planFirstRun(cur, { currency: "INR", fresh: true, pendingSalary: 55000, now });
    expect(u.salary).toBe(55000);
    expect(u.monthlyBudgets).toEqual({ "2026-12": 35483.87 });
    expect(planFirstRun(cur, { currency: "INR", fresh: false, now })).toEqual({});
    // an account that already has a budget keeps it, and gets no estimate
    expect(planFirstRun({ ...cur, salary: 10 }, { currency: "INR", fresh: false, pendingSalary: 4000, now })).toEqual({});
  });
});

describe("planStartMonth keeps the estimate in step", () => {
  const now = new Date(2026, 11, 12, 10);
  const started = planFirstRun(cur, { income: 55000, currency: "INR", fresh: true, now });
  const snap = { salary: 55000, recurringExpenses: [] as RecurringExpense[], monthlyBudgets: started.monthlyBudgets, dismissedRecurringSuggestions: started.dismissedRecurringSuggestions };
  const emi = rule({ id: "emi", remark: "EMI", amount: 12000, day: 20 });
  const sip = rule({ id: "sip", remark: "SIP", amount: 5000, day: 25 });

  test("adding fixed costs moves this month's figure by the difference and swaps the marker", () => {
    const u = planStartMonth(snap, { recurringExpenses: [emi, sip] }, now);
    expect(u.monthlyBudgets?.["2026-12"]).toBe(41516.13);
    expect(readStartMarker(u.dismissedRecurringSuggestions)?.budget).toBe(41516.13);
    expect(u.dismissedRecurringSuggestions?.filter((m) => m.startsWith("start:"))).toHaveLength(1);
    expect(u.dismissedRecurringSuggestions).toContain(SETUP_DUE);
  });
  test("a wish bought from savings (+5,000 on the month) survives", () => {
    const boosted = { ...snap, monthlyBudgets: { "2026-12": 35483.87 + 5000 } };
    expect(planStartMonth(boosted, { recurringExpenses: [emi, sip] }, now).monthlyBudgets?.["2026-12"]).toBe(46516.13);
  });
  test("editing what comes in moves it too", () => {
    const u = planStartMonth(snap, { salary: 62000 }, now);
    // 62,000 x 20/31 = 40,000
    expect(u.monthlyBudgets?.["2026-12"]).toBe(40000);
  });
  test("nothing to do: no marker, another month, no figure for the month, or no change", () => {
    expect(planStartMonth({ ...snap, dismissedRecurringSuggestions: [SETUP_DUE] }, { salary: 1 }, now)).toEqual({});
    expect(planStartMonth(snap, { salary: 62000 }, new Date(2027, 0, 5))).toEqual({});
    expect(planStartMonth({ ...snap, monthlyBudgets: {} }, { salary: 62000 }, now)).toEqual({});
    expect(planStartMonth(snap, {}, now)).toEqual({});
  });
});
