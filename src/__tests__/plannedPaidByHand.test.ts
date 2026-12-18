import { getPlannedByDay } from "@/lib/dayLedger";
import type { Expense, RecurringExpense } from "@/types";

const rule = { id: "r1", category: "rent", amount: 17000, day: 1, remark: "Rent", frequency: "monthly", active: true, createdAt: 0 } as unknown as RecurringExpense;
const entry = (over: Partial<Expense>) =>
  ({ id: "e1", category: "rent", amount: 17000, day: 3, month: 12, year: 2026, remark: "rent", createdAt: 1, ...over }) as unknown as Expense;

describe("a bill paid by hand and also set up as repeating", () => {
  test("is counted once: the hand entry pays that occurrence", () => {
    const planned = getPlannedByDay([rule], [entry({ day: 30 })], 12, 2026, 1); // paid on the 30th, rule is the 1st: too far apart
    expect(planned.get(1)?.length).toBe(1);
    const near = getPlannedByDay([rule], [entry({ day: 3 })], 12, 2026, 1);
    expect(near.size).toBe(0);
  });
  test("a different amount does not pay it", () => {
    expect(getPlannedByDay([rule], [entry({ amount: 16000 })], 12, 2026, 1).get(1)?.length).toBe(1);
  });
  test("one entry pays one occurrence only", () => {
    const weekly = { ...rule, frequency: "weekly", day: 1 } as unknown as RecurringExpense;
    const planned = getPlannedByDay([weekly], [entry({ day: 3 })], 12, 2026, 1);
    const total = Array.from(planned.values()).flat().length;
    const all = Array.from(getPlannedByDay([weekly], [], 12, 2026, 1).values()).flat().length;
    expect(total).toBe(all - 1);
  });
});
