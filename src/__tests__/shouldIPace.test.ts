/// <reference types="jest" />
/**
 * "Should I?" (the add form and the wishlist share canAfford):
 *  - spending above the month's pace does not make a small, in-today purchase "wait";
 *  - a first month with no past month promises no date;
 *  - bills still to come are held back; an over-budget month has no room.
 */
import { buildMonthPicture } from "@/lib/notificationDigest";
import { canAfford } from "@/lib/affordability";
import { typicalMonthlySurplus } from "@/lib/wishlist";
import type { Expense, RecurringExpense } from "@/types";

let n = 0;
const ex = (day: number, amount: number, extra: Partial<Expense> = {}): Expense =>
  ({ id: `e${n++}`, category: "eat-out", amount, day, month: 12, year: 2026, remark: "", isRecurring: false, recurringId: null, createdAt: 0, updatedAt: 0, deletedAt: null, ...extra }) as unknown as Expense;
const rule = (id: string, amount: number, day: number): RecurringExpense =>
  ({ id, remark: id, amount, category: "bills", day, frequency: "monthly", active: true, createdAt: Date.UTC(2026, 0, 1) }) as unknown as RecurringExpense;
const rent = ex(1, 18000, { category: "bills", isRecurring: true, recurringId: "rent" } as Partial<Expense>);
const days = (perDay: number) => Array.from({ length: 17 }, (_, i) => ex(i + 1, perDay));

function ask(amount: number, exps: Expense[], rules: RecurringExpense[], past: { budget: number; total: number; count: number }[], today = 18) {
  const pic = buildMonthPicture({ expenses: exps, recurring: rules, budget: 55000, month: 12, year: 2026, now: new Date(2026, 11, today, 13) });
  return canAfford({ amount, spine: pic.spine, forecast: pic.forecast, month: 12, year: 2026, typicalMonthlySurplus: typicalMonthlySurplus(past), firstMonth: !past.some((m) => m.count > 0) });
}
const history = [{ budget: 55000, total: 50000, count: 80 }, { budget: 55000, total: 52000, count: 80 }];
const rules = [rule("rent", 18000, 1), rule("net", 999, 20)];

describe("spending above the month's pace", () => {
  test("a purchase that fits in today's number is go ahead, not wait a month", () => {
    const a = ask(300, [...days(1300), rent], rules, history);
    expect(a.verdict).toBe("comfortable");
    expect(a.affordableFrom).toBeNull();
  });
  test("one well past today's number is still not yet, with a month", () => {
    const a = ask(3000, [...days(1300), rent], rules, history);
    expect(a.verdict).toBe("tight");
    expect(a.affordableFrom).toEqual({ month: 1, year: 2027 });
  });
  test("comfortable today is at most today's share of what is left", () => {
    const a = ask(300, [...days(1300), rent], rules, history);
    expect(a.comfortableToday).toBeLessThanOrEqual(a.freePerDay + 0.05);
  });
});

describe("a first month", () => {
  test("no past month: no promised date", () => {
    const a = ask(15000, [rent], rules, []);
    expect(a.verdict).toBe("tight");
    expect(a.waitMonths).toBe(0);
    expect(a.affordableFrom).toBeNull();
  });
});

describe("what is held back", () => {
  test("a bill still to come is reserved before anything is free", () => {
    const a = ask(0.01, [...days(1300), rent], rules, history);
    expect(a.headroom).toBe(55000 - 18000 - 17 * 1300 - 999);
  });
  test("a month already past its budget has no room at all", () => {
    expect(ask(300, [...days(2400), rent], [rule("rent", 18000, 1)], [{ budget: 55000, total: 60000, count: 80 }]).verdict).toBe("over");
  });
});
