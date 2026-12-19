/// <reference types="jest" />
/**
 * "What comes in", month by month: each row's Given is what the month is
 * judged against (beside everything it spent, red when spent is more). It is
 * resolved the way every other screen resolves the month (resolveMonthBudgetFor:
 * the start month's days before sign-up counted once, the kept answer used),
 * before carry-over, which this screen leaves out on purpose. The figure saved
 * for the month stays what the edit sheet shows and edits.
 */
import { resolveMonthBudgetFor, resolveMonthGiven, setupFromSignIn, startMarker, startShare, withMarker, withoutStartMarker, readStartMarker } from "@/lib/onboarding";
import { addMoney, subMoney } from "@/lib/money";
import { readSource } from "./helpers/contractAssertions";
import type { Expense, RecurringExpense } from "@/types";

const SALARY = 60000;
const emi = { id: "emi", amount: 12000, category: "bills", active: true, frequency: "monthly", day: 20, remark: "EMI", createdAt: 0 } as unknown as RecurringExpense;

let n = 0;
function spend(day: number, amount: number, extra: Partial<Expense> = {}, month = 12, year = 2026): Expense {
  n += 1;
  return { id: `g${n}`, category: "food", amount, day, month, year, createdAt: 0, updatedAt: 0, deletedAt: null, deviceId: "d", ...extra };
}

function settings(over: Record<string, unknown> = {}) {
  return {
    salary: SALARY,
    monthlyBudgets: {} as Record<string, number>,
    rolloverEnabled: false,
    rolloverHistory: {} as Record<string, number>,
    dismissedRecurringSuggestions: [] as string[],
    recurringExpenses: [] as RecurringExpense[],
    ...over,
  };
}

/** The row as BudgetScreen builds it: Given, spent, red when over. */
function row(s: ReturnType<typeof settings>, month: number, year: number, rows: Expense[]) {
  const given = resolveMonthGiven(s, month, year, rows);
  const spent = rows.filter((r) => !r.deletedAt && r.month === month && r.year === year).reduce((t, r) => addMoney(t, r.amount), 0);
  return { given, spent, over: given > 0 && spent > given, saved: s.monthlyBudgets[`${year}-${String(month).padStart(2, "0")}`] };
}

describe("ordinary months are unchanged", () => {
  test("no figure of its own: Given is what comes in", () => {
    expect(row(settings(), 11, 2026, [spend(3, 1000, {}, 11)]).given).toBe(SALARY);
  });
  test("a figure set for the month: Given is that figure", () => {
    expect(row(settings({ monthlyBudgets: { "2026-11": 45000 } }), 11, 2026, []).given).toBe(45000);
  });
  test("carry-over is left out, as the screen says ('Each month starts at its own figure')", () => {
    const s = settings({ rolloverEnabled: true, rolloverHistory: { "2026-10": 5000 }, monthlyBudgets: { "2026-11": 45000 } });
    expect(resolveMonthBudgetFor(s, 11, 2026, [])).toBe(50000);
    expect(row(s, 11, 2026, []).given).toBe(45000);
  });
});

describe("the start month is judged as every other screen judges it", () => {
  // The audit account: started 18 Dec, ₹20,418 logged for 1–17 Dec, ₹12,000 EMI.
  const s = settings({ monthlyBudgets: { "2026-12": 33677.42 }, dismissedRecurringSuggestions: ["setup:due", "start:2026-12-18:3367742"], recurringExpenses: [emi] });
  const logged = [spend(2, 8000), spend(7, 6418), spend(12, 6000)];

  test("Given counts the days before sign-up once: ₹54,095.42, as on Month", () => {
    const r = row(s, 12, 2026, logged);
    expect(r.saved).toBe(33677.42);
    expect(r.given).toBe(54095.42);
    expect(r.given).toBe(resolveMonthBudgetFor(s, 12, 2026, logged));
  });
  test("so a month that is under budget everywhere else is not red here", () => {
    const rows = [...logged, spend(20, 12000, { isRecurring: true, recurringId: "emi" }), spend(19, 9000)];
    const r = row(s, 12, 2026, rows);
    expect(r.spent).toBe(41418);
    // against the saved figure alone this was 'over' (41,418 > 33,677.42)
    expect(r.spent > r.saved).toBe(true);
    expect(r.over).toBe(false);
  });
  test("nothing logged before sign-up: Given is the saved figure", () => {
    expect(row(s, 12, 2026, []).given).toBe(33677.42);
  });
  test("with an answer, after an older device's stale write: Given resolves from the answer", () => {
    const u = setupFromSignIn({ salary: 0, currency: "INR", hiddenDefaults: [], dismissedRecurringSuggestions: [] }, { salary: SALARY, spentSoFar: 20418 }, new Date(2026, 11, 19, 10))!;
    // what Batch 1a's planStartMonth writes when the EMI is added on an older device
    const marker = readStartMarker(u.dismissedRecurringSuggestions)!;
    const guess = startShare({ income: SALARY, rules: [emi], now: marker.date }).budget;
    const stale = settings({
      monthlyBudgets: { "2026-12": addMoney(39582, subMoney(guess, 39582)) },
      dismissedRecurringSuggestions: withMarker(withoutStartMarker(u.dismissedRecurringSuggestions), startMarker(marker.date, guess)),
      recurringExpenses: [emi],
    });
    const r = row(stale, 12, 2026, []);
    expect(r.saved).toBe(32129.03);
    expect(r.given).toBe(39582);
  });
  test("a figure set by hand (start marker removed): Given is exactly that figure", () => {
    const hand = settings({ monthlyBudgets: { "2026-12": 50000 }, dismissedRecurringSuggestions: ["spent:2026-12:2041800"], recurringExpenses: [emi] });
    expect(row(hand, 12, 2026, logged).given).toBe(50000);
  });
});

describe("the screen", () => {
  const src = readSource("components/you/BudgetScreen.tsx");
  test("Given and red-when-over use the shared resolution", () => {
    expect(src).toContain("const against = resolveMonthGiven(settings, d.getMonth() + 1, d.getFullYear(), live);");
    expect(src).toContain("over: against > 0 && spent > against,");
    expect(src).toContain("{formatCurrency(r.against)}");
  });
  test("the edit sheet still edits the saved figure, and says when the month is judged against more", () => {
    expect(src).toContain('setMonthDraft(r.set !== undefined ? String(r.set) : "");');
    expect(src).toContain("editingRow.set !== undefined && editingRow.against !== editingRow.set");
    expect(src).toContain("The figure saved for {editingRow.full.split(\" \")[0]} is {formatCurrency(editingRow.set)}. Spending is judged against");
  });
});
