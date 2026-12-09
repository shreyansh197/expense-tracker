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
