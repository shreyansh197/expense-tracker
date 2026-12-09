/// <reference types="jest" />
import { planRepair, repairSummary, withTombstone } from "@/lib/settingsRepair";
import type { Expense, RecurringExpense } from "@/types";

const NOW = new Date(2026, 11, 9);
const e = (o: Partial<Expense>): Expense =>
  ({ id: Math.random().toString(36).slice(2), amount: 649, category: "subscriptions", remark: "", createdAt: 1, year: 2026, month: 12, day: 1, ...o }) as Expense;
const rule = (o: Partial<RecurringExpense>): RecurringExpense =>
  ({ id: "x", category: "subscriptions", amount: 649, day: 14, remark: "Netflix", frequency: "monthly", active: true, createdAt: 1, ...o }) as RecurringExpense;
const base = { recurringExpenses: [] as RecurringExpense[], customCategories: [], categories: [], dismissedRecurringSuggestions: [] as string[] };

describe("settings put themselves right", () => {
  test("nothing to do, nothing changes", () => {
    expect(planRepair({ ...base, recurringExpenses: [rule({ id: "r1" })] }, [e({ recurringId: "r1", isRecurring: true })], NOW)).toBeNull();
  });

  test("a lost payment still running comes back; one that stopped long ago does not", () => {
    const entries = [
      e({ isRecurring: true, recurringId: "rent", amount: 15000, remark: "Rent", category: "bills", month: 12 }),
      e({ isRecurring: true, recurringId: "old-gym", amount: 900, remark: "Gym", month: 3 }),
    ];
    const p = planRepair(base, entries, NOW)!;
    expect(p.restoredRules.map((r) => r.id)).toEqual(["rent"]);
    expect(p.patch.recurringExpenses!.map((r) => r.id)).toEqual(["rent"]);
  });

  test("a payment deleted on purpose stays deleted", () => {
    const entries = [e({ isRecurring: true, recurringId: "rent", remark: "Rent" })];
    const settings = { ...base, dismissedRecurringSuggestions: withTombstone([], "recurring", "rent") };
    expect(planRepair(settings, entries, NOW)).toBeNull();
  });

  test("a payment saved twice keeps one copy and drops this month's extra entry", () => {
    const entries = [
      e({ id: "keep-nov", isRecurring: true, recurringId: "r-old", month: 11, day: 14 }),
      e({ id: "keep-dec", isRecurring: true, recurringId: "r-old", day: 9 }),
      e({ id: "extra-dec", isRecurring: true, recurringId: "r-new", day: 9 }),
    ];
    const p = planRepair({ ...base, recurringExpenses: [rule({ id: "r-new", createdAt: 200 }), rule({ id: "r-old", createdAt: 100 })] }, entries, NOW)!;
    expect(p.restoredRules).toHaveLength(0);
    expect(p.patch.recurringExpenses!.map((r) => r.id)).toEqual(["r-old"]);
    expect(p.deleteEntryIds).toEqual(["extra-dec"]);
    expect(p.patch.dismissedRecurringSuggestions).toEqual(["deleted:recurring:r-new"]);
    expect(repairSummary(p)).toBe("Removed 1 duplicate payment.");
  });

  test("a lost category comes back unless it was deleted on purpose", () => {
    const entries = [e({ category: "pet-care-k3f9" })];
    const p = planRepair(base, entries, NOW)!;
    expect(p.patch.customCategories![0].label).toBe("Pet care");
    expect(p.patch.categories).toEqual(["pet-care-k3f9"]);
    expect(repairSummary(p)).toBe("Brought back 1 category.");
    expect(planRepair({ ...base, dismissedRecurringSuggestions: withTombstone([], "category", "pet-care-k3f9") }, entries, NOW)).toBeNull();
  });

  test("a category id the app did not make is left alone", () => {
    expect(planRepair(base, [e({ category: "food" })], NOW)).toBeNull();
  });

  test("says what it did in one line", () => {
    const r = { patch: {}, deleteEntryIds: [], restoredRules: [rule({})], restoredCategories: [{} as never], merged: [rule({})] };
    expect(repairSummary(r)).toBe("Brought back 1 recurring payment and 1 category; removed 1 duplicate payment.");
  });

  test("the deleted list keeps old suggestion keys and never repeats an id", () => {
    expect(withTombstone(withTombstone(["sugg:netflix"], "recurring", "r1"), "recurring", "r1")).toEqual(["sugg:netflix", "deleted:recurring:r1"]);
  });
});
