/// <reference types="jest" />
/**
 * Batch 1b: "Since the 1st, about how much has gone out?" is asked on the
 * sign-in path, kept as `spent:YYYY-MM:<minor units>` next to the start
 * marker, and survives later changes to income and fixed costs.
 */
import {
  SETUP_DUE,
  loggedSinceFirst,
  planFirstRun,
  planStartMonth,
  readSpentAnswer,
  readStartMarker,
  resolveMonthBudgetFor,
  setupFromSignIn,
  spentAnswer,
  spentMarker,
  startMarker,
  startMonthCredit,
  startShare,
  startShareNow,
  withSpentAnswer,
  withoutStartMarker,
} from "@/lib/onboarding";
import { getMonthlyTotal } from "@/lib/calculations";
import { getPlannedByDay, getPlannedTotal } from "@/lib/dayLedger";
import { subMoney, sumMoney } from "@/lib/money";
import { readSource } from "./helpers/contractAssertions";
import type { Expense, RecurringExpense, UserSettings } from "@/types";

const SALARY = 60000;
const ANSWER = 20418;
const emi = { id: "emi", amount: 12000, category: "bills", active: true, frequency: "monthly", day: 20, remark: "EMI", createdAt: 0 } as unknown as RecurringExpense;
const rent = { id: "rent", amount: 15000, category: "bills", active: true, frequency: "monthly", day: 5, remark: "Rent", createdAt: 0 } as unknown as RecurringExpense;
const blank = { salary: 0, currency: "INR", hiddenDefaults: [] as string[], dismissedRecurringSuggestions: [] as string[] };
const D18 = new Date(2026, 11, 18, 10);
const D19 = new Date(2026, 11, 19, 10);

let n = 0;
function spend(day: number, amount: number, extra: Partial<Expense> = {}, month = 12, year = 2026): Expense {
  n += 1;
  return { id: `e${n}`, category: "food", amount, day, month, year, createdAt: 0, updatedAt: 0, deletedAt: null, deviceId: "d", ...extra };
}

/** The account after setupFromSignIn wrote its patch (settings as the store would hold them). */
function account(patch: Partial<UserSettings>, rules: RecurringExpense[] = []) {
  return {
    salary: patch.salary ?? 0,
    recurringExpenses: rules,
    monthlyBudgets: patch.monthlyBudgets ?? {},
    rolloverEnabled: false,
    rolloverHistory: {} as Record<string, number>,
    dismissedRecurringSuggestions: patch.dismissedRecurringSuggestions ?? [],
  };
}

/** Today's headline as useHomeLedger works it out, from the shared functions only (as in startMonthCredit.test). */
function headline(expenses: Expense[], s: ReturnType<typeof account>, today: number) {
  const budget = resolveMonthBudgetFor(s, 12, 2026, expenses);
  const spent = getMonthlyTotal(expenses, 12, 2026);
  const toCome = sumMoney(Array.from(getPlannedByDay(s.recurringExpenses, expenses, 12, 2026, today).values()).map((i) => getPlannedTotal(i)));
  const free = subMoney(subMoney(budget, spent), toCome);
  return { budget, spent, toCome, free, perDay: Math.floor(free / (31 - today + 1)) };
}

describe("the spent marker", () => {
  test("is spent:YYYY-MM:<minor units>, read back per month", () => {
    expect(spentMarker("2026-12", 20418)).toBe("spent:2026-12:2041800");
    expect(spentMarker("2026-12", 0)).toBe("spent:2026-12:0");
    expect(readSpentAnswer(["spent:2026-12:2041850"], "2026-12")).toBe(20418.5);
    expect(readSpentAnswer(["spent:2026-11:100"], "2026-12")).toBeUndefined();
    expect(readSpentAnswer(undefined, "2026-12")).toBeUndefined();
    // malformed or negative is not an answer
    expect(readSpentAnswer(["spent:2026-12:-5", "spent:2026-12:abc", "spent:2026-12"], "2026-12")).toBeUndefined();
  });
  test("withSpentAnswer replaces this month's answer, keeps other months and every other marker", () => {
    const list = [SETUP_DUE, "start:2026-12-18:3367742", "spent:2026-11:500", "spent:2026-12:100", "deleted:recurring:x"];
    expect(withSpentAnswer(list, "2026-12", ANSWER)).toEqual([SETUP_DUE, "start:2026-12-18:3367742", "spent:2026-11:500", "deleted:recurring:x", "spent:2026-12:2041800"]);
    expect(withSpentAnswer(list, "2026-12", undefined)).toEqual([SETUP_DUE, "start:2026-12-18:3367742", "spent:2026-11:500", "deleted:recurring:x"]);
  });
  test("spentAnswer: blank, negative and non-numbers are 'not sure'", () => {
    expect(spentAnswer(undefined)).toBeUndefined();
    expect(spentAnswer(null)).toBeUndefined();
    expect(spentAnswer(Number.NaN)).toBeUndefined();
    expect(spentAnswer(-1)).toBeUndefined();
    expect(spentAnswer(0)).toBe(0);
    expect(spentAnswer(20418.005)).toBe(20418.01);
  });
});

describe("readStartMarker ignores spent: markers (older versions read the list unchanged)", () => {
  test("a spent marker before the start marker is skipped", () => {
    const m = readStartMarker(["spent:2026-12:2041800", SETUP_DUE, "start:2026-12-18:3958200"]);
    expect(m).toMatchObject({ key: "2026-12", budget: 39582 });
    expect(m?.date.getDate()).toBe(18);
  });
  test("a list with only a spent marker has no start marker", () => {
    expect(readStartMarker(["spent:2026-12:2041800"])).toBeNull();
  });
  test("the start marker's format is unchanged by an answer", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, currency: "INR", spentSoFar: ANSWER }, D18)!;
    const start = u.dismissedRecurringSuggestions!.filter((m) => m.startsWith("start:"));
    expect(start).toEqual([startMarker(D18, 39582)]);
    expect(start[0]).toMatch(/^start:\d{4}-\d{2}-\d{2}:-?\d+$/);
  });
  test("removing the start marker (a figure set by hand) leaves the answer, which then does nothing", () => {
    const list = withoutStartMarker(["start:2026-12-18:3958200", "spent:2026-12:2041800"]);
    expect(list).toEqual(["spent:2026-12:2041800"]);
    expect(startShareNow({ salary: SALARY, dismissedRecurringSuggestions: list }, [])).toBeNull();
    expect(planStartMonth({ salary: SALARY, recurringExpenses: [], monthlyBudgets: { "2026-12": 50000 }, dismissedRecurringSuggestions: list }, { recurringExpenses: [emi] }, D18)).toEqual({});
  });
});

describe("setupFromSignIn", () => {
  test("without spentSoFar: the even-share estimate, and no spent marker (unchanged)", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, currency: "INR" }, D18)!;
    // 60,000 x 17/31 = 32,903.23 used before the 18th
    expect(u.monthlyBudgets).toEqual({ "2026-12": 27096.77 });
    expect(u.dismissedRecurringSuggestions).toEqual([SETUP_DUE, startMarker(D18, 27096.77)]);
    expect(u.dismissedRecurringSuggestions!.some((m) => m.startsWith("spent:"))).toBe(false);
  });
  test("with spentSoFar: the answer replaces the estimate and is kept as a marker", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, currency: "INR", spentSoFar: ANSWER }, D18)!;
    expect(u.salary).toBe(SALARY);
    expect(u.monthlyBudgets).toEqual({ "2026-12": 39582 });
    expect(u.dismissedRecurringSuggestions).toEqual([SETUP_DUE, startMarker(D18, 39582), "spent:2026-12:2041800"]);
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
  });
  test("an answer of 0 is an answer (nothing gone out yet), not 'not sure'", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, spentSoFar: 0 }, D18)!;
    expect(u.monthlyBudgets).toEqual({ "2026-12": SALARY });
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(0);
  });
  test("a stray answer is ignored: negative, NaN, or no income", () => {
    expect(setupFromSignIn(blank, { salary: SALARY, spentSoFar: -10 }, D18)).toEqual(setupFromSignIn(blank, { salary: SALARY }, D18));
    expect(setupFromSignIn(blank, { salary: SALARY, spentSoFar: Number.NaN }, D18)).toEqual(setupFromSignIn(blank, { salary: SALARY }, D18));
    expect(setupFromSignIn(blank, { spentSoFar: ANSWER }, D18)).toBeNull();
  });
  test("on the 1st nothing is estimated, so nothing is kept", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, spentSoFar: ANSWER }, new Date(2026, 11, 1))!;
    expect(u).not.toHaveProperty("monthlyBudgets");
    expect(u.dismissedRecurringSuggestions).toEqual([SETUP_DUE]);
  });
  test("the answer is capped at income (more than came in leaves 0, never a negative month)", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, spentSoFar: 90000 }, D18)!;
    expect(u.monthlyBudgets).toEqual({ "2026-12": 0 });
  });
});

describe("planFirstRun keeps the answer with the start marker", () => {
  test("first run's answer is stored too (the other entry to the same question)", () => {
    const u = planFirstRun(blank, { income: SALARY, currency: "INR", fresh: true, now: D18, spentSoFar: ANSWER });
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
  });
  test("skipping first run with a waiting sign-in answer keeps its spentSoFar", () => {
    const u = planFirstRun(blank, { currency: "INR", fresh: true, pendingSalary: SALARY, now: D18, spentSoFar: ANSWER });
    expect(u.monthlyBudgets).toEqual({ "2026-12": 39582 });
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
  });
  test("setting up again in the same month with 'not sure' drops the old answer", () => {
    const stale = { ...blank, dismissedRecurringSuggestions: ["start:2026-12-10:100", "spent:2026-12:500000"] };
    const u = planFirstRun(stale, { income: SALARY, currency: "INR", fresh: false, now: D18 });
    expect(u.dismissedRecurringSuggestions).toEqual([startMarker(D18, 27096.77)]);
  });
});

describe("planStartMonth keeps the answer", () => {
  const start = setupFromSignIn(blank, { salary: SALARY, currency: "INR", spentSoFar: ANSWER }, D18)!;
  const snap = { salary: SALARY, recurringExpenses: [] as RecurringExpense[], monthlyBudgets: start.monthlyBudgets!, dismissedRecurringSuggestions: start.dismissedRecurringSuggestions! };

  test("adding an EMI after the start day: the figure stays income less the answer", () => {
    const u = planStartMonth(snap, { recurringExpenses: [emi] }, D19);
    // the EMI is due after the 18th, so nothing of it was paid before: the answer is untouched
    expect(u).toEqual({});
    // without the fix this recomputed the estimate: 27,096.77 + (60,000 − 12,000) x 17/31 changes
    expect(startShare({ income: SALARY, rules: [emi], now: D18, spentSoFar: ANSWER }).budget).toBe(39582);
  });
  test("adding a bill due before the start day: only that bill comes off the answer, never the estimate", () => {
    const u = planStartMonth(snap, { recurringExpenses: [emi, rent] }, D19);
    // rent (15,000 on the 5th) is logged by the app on its day: 20,418 − 15,000 = 5,418 of everyday spending before
    expect(u.monthlyBudgets?.["2026-12"]).toBe(54582);
    expect(readStartMarker(u.dismissedRecurringSuggestions)?.budget).toBe(54582);
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
  });
  test("changing what comes in keeps the answer", () => {
    const u = planStartMonth(snap, { salary: 70000 }, D19);
    expect(u.monthlyBudgets?.["2026-12"]).toBe(70000 - ANSWER);
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
  });
  test("a series of changes: EMI, then income, then EMI removed — the answer holds throughout", () => {
    let s = { ...snap };
    const steps: Partial<Pick<UserSettings, "salary" | "recurringExpenses">>[] = [{ recurringExpenses: [emi] }, { salary: 65000 }, { recurringExpenses: [] }];
    for (const patch of steps) {
      const u = planStartMonth(s, patch, D19);
      s = { ...s, ...(patch as object), ...u } as typeof s;
    }
    expect(s.monthlyBudgets["2026-12"]).toBe(65000 - ANSWER);
    expect(readSpentAnswer(s.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
  });
  test("a wish bought from savings (+5,000 on the month) still survives an EMI with an answer", () => {
    const boosted = { ...snap, monthlyBudgets: { "2026-12": 39582 + 5000 } };
    expect(planStartMonth(boosted, { recurringExpenses: [rent] }, D19).monthlyBudgets?.["2026-12"]).toBe(54582 + 5000);
  });
  test("a new answer (Today's sheet, or Yes after an import) replaces the estimate by difference", () => {
    const est = setupFromSignIn(blank, { salary: SALARY }, D18)!;
    const s = { salary: SALARY, recurringExpenses: [emi], monthlyBudgets: est.monthlyBudgets!, dismissedRecurringSuggestions: est.dismissedRecurringSuggestions! };
    const u = planStartMonth(s, { spentSoFar: ANSWER }, D19);
    expect(u.monthlyBudgets?.["2026-12"]).toBe(39582);
    expect(readStartMarker(u.dismissedRecurringSuggestions)?.budget).toBe(39582);
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
    expect(u.dismissedRecurringSuggestions!.filter((m) => m.startsWith("start:"))).toHaveLength(1);
  });
  test("a new answer that equals the estimate still records the answer", () => {
    const est = setupFromSignIn(blank, { salary: SALARY }, D18)!;
    const s = { salary: SALARY, recurringExpenses: [] as RecurringExpense[], monthlyBudgets: est.monthlyBudgets!, dismissedRecurringSuggestions: est.dismissedRecurringSuggestions! };
    const u = planStartMonth(s, { spentSoFar: 32903.23 }, D19);
    expect(u).not.toHaveProperty("monthlyBudgets");
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(32903.23);
  });
  test("nothing to do: the same answer again, another month, or no start marker", () => {
    expect(planStartMonth(snap, { spentSoFar: ANSWER }, D19)).toEqual({});
    expect(planStartMonth(snap, { spentSoFar: 1000 }, new Date(2027, 0, 3))).toEqual({});
    expect(planStartMonth({ ...snap, dismissedRecurringSuggestions: ["spent:2026-12:2041800"] }, { spentSoFar: 1000 }, D19)).toEqual({});
  });
  test("an account from before 1b (no spent marker) behaves exactly as before", () => {
    const est = setupFromSignIn(blank, { salary: SALARY }, D18)!;
    const s = { salary: SALARY, recurringExpenses: [] as RecurringExpense[], monthlyBudgets: est.monthlyBudgets!, dismissedRecurringSuggestions: est.dismissedRecurringSuggestions! };
    const u = planStartMonth(s, { recurringExpenses: [emi] }, D19);
    const expected = startShare({ income: SALARY, rules: [emi], now: D18 }).budget;
    expect(u.monthlyBudgets?.["2026-12"]).toBe(expected);
    expect(u.dismissedRecurringSuggestions).toEqual([SETUP_DUE, startMarker(D18, expected)]);
  });
});

describe("startShareNow: the start month as Today's receipt works it", () => {
  test("uses the kept answer and says so", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, spentSoFar: ANSWER }, D18)!;
    const s = startShareNow({ salary: SALARY, dismissedRecurringSuggestions: u.dismissedRecurringSuggestions }, [emi])!;
    expect(s.answered).toBe(true);
    expect(s.usedBefore).toBe(ANSWER);
    expect(s.budget).toBe(39582);
  });
  test("without an answer it is the estimate", () => {
    const u = setupFromSignIn(blank, { salary: SALARY }, D18)!;
    const s = startShareNow({ salary: SALARY, dismissedRecurringSuggestions: u.dismissedRecurringSuggestions }, [])!;
    expect(s.answered).toBe(false);
    expect(s.budget).toBe(27096.77);
  });
  test("no start marker or no income: null", () => {
    expect(startShareNow({ salary: SALARY, dismissedRecurringSuggestions: [] }, [])).toBeNull();
    expect(startShareNow({ salary: 0, dismissedRecurringSuggestions: ["start:2026-12-18:1"] }, [])).toBeNull();
  });
});

describe("loggedSinceFirst (the import question's total)", () => {
  const markers = ["start:2026-12-18:2709677"];
  test("everything logged before the start day in the start month, bills included", () => {
    const rows = [spend(2, 1000), spend(10, 418), spend(5, 19000, { recurringId: "rent", isRecurring: true }), spend(18, 999), spend(25, 50), spend(3, 77, {}, 11)];
    expect(loggedSinceFirst(markers, rows, "INR")).toBe(20418);
  });
  test("deleted rows don't count; nothing before the start day is null", () => {
    expect(loggedSinceFirst(markers, [spend(2, 1000, { deletedAt: 5 }), spend(20, 10)], "INR")).toBeNull();
  });
  test("another currency before the start day: null (no honest single total)", () => {
    expect(loggedSinceFirst(markers, [spend(2, 1000), spend(3, 10, { currency: "USD" })], "INR")).toBeNull();
    expect(loggedSinceFirst(markers, [spend(2, 1000, { currency: "INR" })], "INR")).toBe(1000);
  });
  test("no start marker: null", () => {
    expect(loggedSinceFirst([], [spend(2, 1000)], "INR")).toBeNull();
  });
});

describe("the audit scenario, with Batch 1a's credit", () => {
  // ₹60,000 a month, ₹12,000 EMI on the 20th, ₹20,418 logged for 1–17 Dec.
  const logged = [spend(2, 8000), spend(7, 6418), spend(12, 6000)];
  test("signed up on the 18th and answered ₹20,418, then added the EMI: ₹1,970 a day (the plan's figure)", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, currency: "INR", spentSoFar: ANSWER }, D18)!;
    let s = account(u);
    s = { ...s, recurringExpenses: [emi], ...planStartMonth(s, { recurringExpenses: [emi] }, D18) } as typeof s;
    expect(headline([], s, 18).perDay).toBe(1970);
    // and the 1,970 holds once the same ₹20,418 is imported: counted once (1a's credit), not twice
    expect(headline(logged, s, 18).perDay).toBe(1970);
  });
  test("estimate, import, then Yes: Today goes from ₹1,548 to ₹1,970 on the 18th", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, currency: "INR" }, D18)!;
    let s = account(u);
    s = { ...s, recurringExpenses: [emi], ...planStartMonth(s, { recurringExpenses: [emi] }, D18) } as typeof s;
    expect(headline(logged, s, 18).perDay).toBe(1548);
    const total = loggedSinceFirst(s.dismissedRecurringSuggestions, logged, "INR")!;
    expect(total).toBe(ANSWER);
    s = { ...s, ...planStartMonth(s, { spentSoFar: total }, D18) } as typeof s;
    expect(headline(logged, s, 18).perDay).toBe(1970);
    // nothing of the days before the start is guessed any more
    expect(startMonthCredit(s.dismissedRecurringSuggestions, SALARY, logged, 12, 2026).unlogged).toBe(0);
  });
  test("on the 19th (13 days left) the same inputs give ₹2,121", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, currency: "INR", spentSoFar: ANSWER }, D19)!;
    let s = account(u);
    s = { ...s, recurringExpenses: [emi], ...planStartMonth(s, { recurringExpenses: [emi] }, D19) } as typeof s;
    expect(headline([], s, 19).perDay).toBe(2121);
    expect(startShareNow(s, [emi])!.perDay).toBe(2121);
  });
  test("an answer below what was logged: the logged amount counts (D1: the larger of the two)", () => {
    const u = setupFromSignIn(blank, { salary: SALARY, currency: "INR", spentSoFar: 10000 }, D18)!;
    let s = account(u);
    s = { ...s, recurringExpenses: [emi], ...planStartMonth(s, { recurringExpenses: [emi] }, D18) } as typeof s;
    expect(headline(logged, s, 18).perDay).toBe(1970);
  });
});

describe("the sign-in path carries the answer, and only to a new account's setup", () => {
  const shell = readSource("components/layout/AppShell.tsx");
  const signIn = readSource("components/welcome/SignInScreen.tsx");
  test("AppShell keeps spentSoFar out of the settings write for a returning account", () => {
    expect(shell).toContain("let updates: { salary?: number; currency?: string } = {};");
    expect(shell).toContain("if (!(getSettingsSnapshot().salary > 0)) void updateSettings(updates);");
    expect(shell).toContain("spentSoFar = spentAnswer(p.spentSoFar);");
  });
  test("the sign-in screen asks from the 3rd, under the income, with first run's words", () => {
    expect(signIn).toContain("const asksSpent = month.today > 2;");
    expect(signIn).toContain("SINCE THE 1ST OF {monthName.toUpperCase()}, ABOUT HOW MUCH HAS GONE OUT?");
    expect(signIn).toContain('placeholder="Not sure"');
    expect(readSource("components/welcome/FirstRun.tsx")).toContain("SINCE THE 1ST OF {monthName.toUpperCase()}, ABOUT HOW MUCH HAS GONE OUT?");
  });
});
