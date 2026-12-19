/// <reference types="jest" />
/**
 * Batch 1b follow-up: an app version from before the "since the 1st" answer
 * (Batch 1a) can rewrite the start month's figure from the even-share guess.
 * The newer version must still resolve the month from the answer, the same
 * way for the headline and the receipt, without writing anything on load,
 * and its next change must save the right figure again.
 */
import {
  nextRolloverHistory,
  planStartMonth,
  readSpentAnswer,
  readStartMarker,
  resolveMonthBudgetFor,
  setupFromSignIn,
  startMarker,
  startMonthCredit,
  startMonthFigure,
  startShare,
  startShareNow,
  withMarker,
  withoutStartMarker,
} from "@/lib/onboarding";
import { getMonthlyTotal } from "@/lib/calculations";
import { getPlannedByDay, getPlannedTotal } from "@/lib/dayLedger";
import { resolveMonthBudget } from "@/lib/notificationDigest";
import { addMoney, subMoney, sumMoney } from "@/lib/money";
import { readSource } from "./helpers/contractAssertions";
import type { Expense, RecurringExpense, UserSettings } from "@/types";

const SALARY = 60000;
const ANSWER = 20418;
const D19 = new Date(2026, 11, 19, 10);
const emi = { id: "emi", amount: 12000, category: "bills", active: true, frequency: "monthly", day: 20, remark: "EMI", createdAt: 0 } as unknown as RecurringExpense;
const rent = { id: "rent", amount: 15000, category: "bills", active: true, frequency: "monthly", day: 5, remark: "Rent", createdAt: 0 } as unknown as RecurringExpense;

type Account = {
  salary: number;
  recurringExpenses: RecurringExpense[];
  monthlyBudgets: Record<string, number>;
  rolloverEnabled: boolean;
  rolloverHistory: Record<string, number>;
  dismissedRecurringSuggestions: string[];
};

/** Batch 1a's planStartMonth, as an older app version runs it (no answer: always the even-share guess). */
function olderPlanStartMonth(
  current: Pick<UserSettings, "salary" | "recurringExpenses" | "monthlyBudgets" | "dismissedRecurringSuggestions">,
  patch: Partial<Pick<UserSettings, "salary" | "recurringExpenses">>,
  now: Date,
): Partial<UserSettings> {
  const marker = readStartMarker(current.dismissedRecurringSuggestions);
  if (!marker) return {};
  if (marker.key !== `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`) return {};
  const own = current.monthlyBudgets?.[marker.key];
  if (own === undefined || !(Number(own) > 0)) return {};
  const salary = patch.salary ?? current.salary;
  if (!(salary > 0)) return {};
  const rules = patch.recurringExpenses ?? current.recurringExpenses ?? [];
  const next = startShare({ income: salary, rules, now: marker.date }).budget;
  if (next === marker.budget) return {};
  return {
    monthlyBudgets: { ...(current.monthlyBudgets ?? {}), [marker.key]: addMoney(Number(own), subMoney(next, marker.budget)) },
    dismissedRecurringSuggestions: withMarker(withoutStartMarker(current.dismissedRecurringSuggestions), startMarker(marker.date, next)),
  };
}

/** Answered ₹20,418 on the sign-in screen on 19 Dec (newer device). */
function answeredAccount(): Account {
  const u = setupFromSignIn({ salary: 0, currency: "INR", hiddenDefaults: [], dismissedRecurringSuggestions: [] }, { salary: SALARY, spentSoFar: ANSWER }, D19)!;
  return {
    salary: SALARY,
    recurringExpenses: [],
    monthlyBudgets: u.monthlyBudgets!,
    rolloverEnabled: false,
    rolloverHistory: {},
    dismissedRecurringSuggestions: u.dismissedRecurringSuggestions!,
  };
}

/** The older device adds the ₹12,000 EMI: its write, applied as sync would apply it. */
function afterOlderDeviceAddsEmi(): Account {
  const s = answeredAccount();
  return { ...s, recurringExpenses: [emi], ...olderPlanStartMonth(s, { recurringExpenses: [emi] }, D19) } as Account;
}

/** Today's headline (useHomeLedger, from the shared functions only). */
function headline(s: Account, expenses: Expense[], today: number) {
  const budget = resolveMonthBudgetFor(s, 12, 2026, expenses);
  const spent = getMonthlyTotal(expenses, 12, 2026);
  const toCome = sumMoney(Array.from(getPlannedByDay(s.recurringExpenses, expenses, 12, 2026, today).values()).map((i) => getPlannedTotal(i)));
  const free = subMoney(subMoney(budget, spent), toCome);
  return { budget, free, perDay: Math.floor(free / (31 - today + 1)) };
}

/** "How this number is worked out" (HomeScreen): comes in − not logged before today − spent − still to come. */
function receipt(s: Account, expenses: Expense[], today: number) {
  const c = startMonthCredit(s.dismissedRecurringSuggestions, s.salary, expenses, 12, 2026, s.recurringExpenses);
  const rest = subMoney(s.salary, c.unlogged);
  const spent = getMonthlyTotal(expenses, 12, 2026);
  const toCome = sumMoney(Array.from(getPlannedByDay(s.recurringExpenses, expenses, 12, 2026, today).values()).map((i) => getPlannedTotal(i)));
  const free = subMoney(subMoney(rest, spent), toCome);
  return { rest, unlogged: c.unlogged, free, perDay: Math.floor(free / (31 - today + 1)) };
}

describe("an older device rewrites the start month after an answer", () => {
  test("the older write: the stale guess is stored, the answer marker survives", () => {
    const s = afterOlderDeviceAddsEmi();
    expect(s.monthlyBudgets["2026-12"]).toBe(32129.03);
    expect(readStartMarker(s.dismissedRecurringSuggestions)?.budget).toBe(32129.03);
    expect(readSpentAnswer(s.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
  });

  test("headline and receipt both resolve ₹39,582 from the answer, not the stale ₹32,129.03", () => {
    const s = afterOlderDeviceAddsEmi();
    expect(startMonthFigure(s.dismissedRecurringSuggestions, s.salary, 12, 2026, s.recurringExpenses)).toMatchObject({
      stored: 32129.03,
      budget: 39582,
      usedBefore: ANSWER,
      answered: true,
    });
    const h = headline(s, [], 19);
    const r = receipt(s, [], 19);
    expect(h.budget).toBe(39582);
    expect(r.rest).toBe(39582);
    expect(r.unlogged).toBe(ANSWER);
    // and the same day's number: (39,582 − 12,000) ÷ 13
    expect(h.perDay).toBe(2121);
    expect(r.perDay).toBe(h.perDay);
    // the receipt's start-month rows (HomeScreen's startCalc) agree too
    expect(startShareNow(s, s.recurringExpenses)!.budget).toBe(39582);
  });

  test("with spends logged before the start day, headline and receipt still agree", () => {
    const s = afterOlderDeviceAddsEmi();
    const logged: Expense[] = [
      { id: "a", category: "food", amount: 8000, day: 2, month: 12, year: 2026, createdAt: 0, updatedAt: 0, deletedAt: null, deviceId: "d" } as Expense,
      { id: "b", category: "food", amount: 4000, day: 9, month: 12, year: 2026, createdAt: 0, updatedAt: 0, deletedAt: null, deviceId: "d" } as Expense,
    ];
    const h = headline(s, logged, 19);
    const r = receipt(s, logged, 19);
    expect(r.unlogged).toBe(ANSWER - 12000);
    expect(r.free).toBe(h.free);
    expect(r.perDay).toBe(h.perDay);
    expect(h.perDay).toBe(2121);
  });

  test("loading on the newer device writes nothing: resolution is pure, and no load path saves settings", () => {
    const s = afterOlderDeviceAddsEmi();
    const before = JSON.stringify(s);
    headline(s, [], 19);
    receipt(s, [], 19);
    startMonthFigure(s.dismissedRecurringSuggestions, s.salary, 12, 2026, s.recurringExpenses);
    nextRolloverHistory({}, [{ key: "2026-12", month: 12, year: 2026, rows: [] }], s);
    expect(JSON.stringify(s)).toBe(before);
    // planStartMonth (the only writer of the start figure) runs from user actions only
    const callers = [
      "components/you/RecurringScreen.tsx",
      "components/you/BudgetScreen.tsx",
      "components/home/FinishSetupCard.tsx",
      "components/home/HomeScreen.tsx",
      "components/you/DataScreen.tsx",
    ];
    for (const f of ["hooks/useCalculations.ts", "contexts/CalculationsContext.tsx", "components/home/useHomeLedger.ts", "hooks/useMonthContext.ts", "hooks/useSettings.ts", "hooks/settingsSync.ts"]) {
      expect(readSource(f)).not.toContain("planStartMonth(");
    }
    for (const f of callers) expect(readSource(f)).toContain("planStartMonth(");
    // on Today, only inside the answer sheet's handler
    const home = readSource("components/home/HomeScreen.tsx");
    const at = home.indexOf("planStartMonth(");
    expect(home.lastIndexOf("onAnswer={(spentSoFar) => {", at)).toBeGreaterThan(-1);
    expect(home.indexOf("planStartMonth(", at + 1)).toBe(-1);
    // the calculations context writes roll-over history only
    expect(readSource("contexts/CalculationsContext.tsx")).toContain("updateSettings({ rolloverHistory: next.history })");
  });

  test("the newer device's next change saves the right figure, and keeps the answer", () => {
    const s = afterOlderDeviceAddsEmi();
    const u = planStartMonth(s, { recurringExpenses: [emi, rent] }, D19);
    const right = startShare({ income: SALARY, rules: [emi, rent], now: D19, spentSoFar: ANSWER }).budget;
    expect(right).toBe(54582);
    expect(u.monthlyBudgets?.["2026-12"]).toBe(54582);
    expect(readStartMarker(u.dismissedRecurringSuggestions)?.budget).toBe(54582);
    expect(readSpentAnswer(u.dismissedRecurringSuggestions, "2026-12")).toBe(ANSWER);
    const after = { ...s, recurringExpenses: [emi, rent], ...u } as Account;
    const fig = startMonthFigure(after.dismissedRecurringSuggestions, after.salary, 12, 2026, after.recurringExpenses)!;
    expect(fig.stored).toBe(fig.budget);
    expect(headline(after, [], 19).budget).toBe(54582);
    expect(receipt(after, [], 19).rest).toBe(54582);
  });

  test("an income change on the newer device also restores it", () => {
    const s = afterOlderDeviceAddsEmi();
    const u = planStartMonth(s, { salary: 70000 }, D19);
    expect(u.monthlyBudgets?.["2026-12"]).toBe(70000 - ANSWER);
  });

  test("a wish bought from savings (+5,000 on the month) is kept through the stale write and the repair", () => {
    const s0 = answeredAccount();
    const boosted = { ...s0, monthlyBudgets: { "2026-12": 39582 + 5000 } };
    const stale = { ...boosted, recurringExpenses: [emi], ...olderPlanStartMonth(boosted, { recurringExpenses: [emi] }, D19) } as Account;
    expect(stale.monthlyBudgets["2026-12"]).toBe(32129.03 + 5000);
    expect(headline(stale, [], 19).budget).toBe(44582);
    expect(planStartMonth(stale, { recurringExpenses: [emi, rent] }, D19).monthlyBudgets?.["2026-12"]).toBe(59582);
  });

  test("roll-over at the end of the month uses the resolved figure too", () => {
    const s = afterOlderDeviceAddsEmi();
    const rows = [{ amount: 30000, day: 25, month: 12, year: 2026, deletedAt: null }] as unknown as Expense[];
    expect(nextRolloverHistory({}, [{ key: "2026-12", month: 12, year: 2026, rows }], s).history["2026-12"]).toBe(39582 - 30000);
  });
});

describe("accounts without an answer are unchanged", () => {
  test("no spent marker: the stored figure, exactly as Batch 1a resolves it", () => {
    const u = setupFromSignIn({ salary: 0, currency: "INR", hiddenDefaults: [], dismissedRecurringSuggestions: [] }, { salary: SALARY }, D19)!;
    const s: Account = { salary: SALARY, recurringExpenses: [emi], monthlyBudgets: u.monthlyBudgets!, rolloverEnabled: false, rolloverHistory: {}, dismissedRecurringSuggestions: u.dismissedRecurringSuggestions! };
    const stale = { ...s, ...olderPlanStartMonth(s, { recurringExpenses: [emi, rent] }, D19) } as Account;
    for (const acc of [s, stale]) {
      const fig = startMonthFigure(acc.dismissedRecurringSuggestions, acc.salary, 12, 2026, acc.recurringExpenses)!;
      expect(fig.answered).toBe(false);
      expect(fig.budget).toBe(fig.stored);
      const oneA = addMoney(resolveMonthBudget(acc, 12, 2026), startMonthCredit(acc.dismissedRecurringSuggestions, acc.salary, [], 12, 2026).credit);
      expect(resolveMonthBudgetFor(acc, 12, 2026, [])).toBe(oneA);
    }
  });
  test("a figure set by hand (start marker removed) is never corrected, even with an old answer left behind", () => {
    const s: Account = { salary: SALARY, recurringExpenses: [emi], monthlyBudgets: { "2026-12": 50000 }, rolloverEnabled: false, rolloverHistory: {}, dismissedRecurringSuggestions: ["spent:2026-12:2041800"] };
    expect(startMonthFigure(s.dismissedRecurringSuggestions, s.salary, 12, 2026, s.recurringExpenses)).toBeNull();
    expect(resolveMonthBudgetFor(s, 12, 2026, [])).toBe(50000);
  });
  test("other months are untouched", () => {
    const s = afterOlderDeviceAddsEmi();
    expect(startMonthFigure(s.dismissedRecurringSuggestions, s.salary, 1, 2027, s.recurringExpenses)).toBeNull();
    expect(resolveMonthBudgetFor(s, 1, 2027, [])).toBe(SALARY);
  });
});

describe("every screen's path passes the fixed costs the answer needs", () => {
  test("Today (useCalculations), the push digest and roll-over", () => {
    const calc = readSource("hooks/useCalculations.ts");
    expect(calc).toContain("{ salary, monthlyBudgets, rolloverEnabled, rolloverHistory, dismissedRecurringSuggestions, recurringExpenses }");
    expect(calc).toContain("startMonthCredit(dismissedRecurringSuggestions, salary, normalizedExpenses, month, year, recurringExpenses)");
    expect(readSource("contexts/CalculationsContext.tsx")).toContain("settings.dismissedRecurringSuggestions,\n    settings.recurringExpenses,\n  );");
    expect(readSource("app/api/push/send/route.ts")).toContain("recurringExpenses: recurring,");
  });
});
