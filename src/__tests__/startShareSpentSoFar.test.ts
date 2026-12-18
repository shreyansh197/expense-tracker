import { startShare } from "@/lib/onboarding";
import type { RecurringExpense } from "@/types";

const rent = { id: "r", amount: 17000, category: "rent", active: true, frequency: "monthly", day: 1, remark: "Rent", createdAt: 0 } as unknown as RecurringExpense;

describe("startShare with what was really spent", () => {
  const now = new Date(2026, 11, 20); // 20 December
  test("no answer keeps the even-share guess", () => {
    const a = startShare({ income: 55000, rules: [rent], now });
    const b = startShare({ income: 55000, rules: [rent], now, spentSoFar: undefined });
    expect(b.usedBefore).toBe(a.usedBefore);
  });
  test("the real figure replaces the guess, with bills already due not counted twice", () => {
    const s = startShare({ income: 55000, rules: [rent], now, spentSoFar: 40000 });
    expect(s.usedBefore).toBe(23000); // 40,000 less the 17,000 rent logged on the 1st
  });
  test("it never goes past income or below zero", () => {
    expect(startShare({ income: 1000, rules: [], now, spentSoFar: 9999 }).usedBefore).toBe(1000);
    expect(startShare({ income: 55000, rules: [rent], now, spentSoFar: 100 }).usedBefore).toBe(0);
  });
});
