/// <reference types="jest" />
import { lostRecurring, lostCategories, labelFromCategoryId } from "@/lib/settingsRecovery";
import type { Expense } from "@/types";

const day = (year: number, month: number, d: number) => ({ year, month, day: d });
const e = (o: Partial<Expense> & { date?: { year: number; month: number; day: number } }): Expense => {
  const { date = day(2026, 12, 1), ...rest } = o;
  return { id: Math.random().toString(36), amount: 100, category: "food", remark: "", createdAt: 1, ...date, ...rest } as Expense;
};
const NOW = new Date(2026, 11, 9);

describe("recovery from entries", () => {
  test("rebuilds a lost monthly rule from its logged payments", () => {
    const entries = [
      e({ isRecurring: true, recurringId: "r-rent", amount: 14000, category: "bills", remark: "Rent", date: day(2026, 10, 1) }),
      e({ isRecurring: true, recurringId: "r-rent", amount: 15000, category: "bills", remark: "Rent", date: day(2026, 11, 1) }),
      e({ isRecurring: true, recurringId: "r-rent", amount: 15000, category: "bills", remark: "Rent", date: day(2026, 12, 1) }),
    ];
    const [r] = lostRecurring(entries, [], NOW);
    expect(r).toMatchObject({ id: "r-rent", amount: 15000, remark: "Rent", category: "bills", frequency: "monthly", day: 1, active: true });
  });

  test("leaves rules that still exist alone", () => {
    const entries = [e({ isRecurring: true, recurringId: "r1" })];
    expect(lostRecurring(entries, [{ id: "r1" } as never], NOW)).toHaveLength(0);
  });

  test("names a lost custom category from its id", () => {
    expect(labelFromCategoryId("pet-care-k3f9")).toBe("Pet care");
    const [c] = lostCategories([e({ category: "pet-care-k3f9" }), e({ category: "food" })], []);
    expect(c.id).toBe("pet-care-k3f9");
    expect(c.label).toBe("Pet care");
    expect(lostCategories([e({ category: "pet-care-k3f9" })], [c])).toHaveLength(0);
  });
});

import { typedAmount } from "@/lib/money";
describe("typing an amount", () => {
  test.each([
    ["1500.50", "1500.50"],
    ["1500.567", "1500.56"],
    ["15.0.5", "15.05"],
    ["1,5", "1.5"],
    [".5", ".5"],
    ["₹ 2,000", "2000"],
    ["1,50,000", "150000"],
    ["12,50", "12.50"],
    ["abc12", "12"],
  ])("%s → %s", (input, out) => expect(typedAmount(input)).toBe(out));
});

import { duplicateRules, sameRule, uniqueById } from "@/lib/settingsRecovery";
import type { RecurringExpense } from "@/types";
describe("a payment saved twice", () => {
  const rule = (o: Partial<RecurringExpense>): RecurringExpense =>
    ({ id: "x", category: "subscriptions", amount: 649, day: 14, remark: "Netflix", frequency: "monthly", active: true, createdAt: 1, ...o }) as RecurringExpense;
  const original = rule({ id: "r-old", createdAt: 100 });
  const byHand = rule({ id: "r-new", createdAt: 200, remark: " netflix " });

  test("is the same payment whatever its id", () => {
    expect(sameRule(original, byHand)).toBe(true);
    expect(sameRule(original, rule({ id: "y", amount: 199 }))).toBe(false);
    expect(sameRule(original, rule({ id: "y", frequency: "annual" }))).toBe(false);
  });

  test("keeps the copy past entries point to, and counts the double log", () => {
    const entries = [
      e({ recurringId: "r-old", isRecurring: true, date: day(2026, 11, 14) }),
      e({ recurringId: "r-old", isRecurring: true, date: day(2026, 12, 9) }),
      e({ recurringId: "r-new", isRecurring: true, date: day(2026, 12, 9) }),
    ];
    const [g] = duplicateRules([byHand, original], entries, NOW);
    expect(g.keep.id).toBe("r-old");
    expect(g.extras.map((x) => x.id)).toEqual(["r-new"]);
    expect(g.extraEntriesThisMonth).toBe(1);
  });

  test("leaves paused copies and different payments alone", () => {
    expect(duplicateRules([original, { ...byHand, active: false }], [], NOW)).toHaveLength(0);
    expect(duplicateRules([original, rule({ id: "z", remark: "Spotify", amount: 119 })], [], NOW)).toHaveLength(0);
  });

  test("is not offered back from entries once it was added again by hand", () => {
    const entries = [e({ isRecurring: true, recurringId: "r-old", amount: 649, remark: "Netflix", category: "subscriptions", date: day(2026, 12, 14) })];
    expect(lostRecurring(entries, [byHand], NOW)).toHaveLength(0);
  });

  test("one id saved twice counts once", () => {
    expect(uniqueById([original, original, byHand]).map((r) => r.id)).toEqual(["r-old", "r-new"]);
  });
});
