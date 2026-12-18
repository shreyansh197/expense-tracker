/// <reference types="jest" />
import { buildRecurringRule, type RuleInput } from "@/lib/recurring";
import { MAX_ENTRY_AMOUNT } from "@/lib/entryLimits";
import type { CategoryMeta, RecurringExpense } from "@/types";

const food: CategoryMeta = { id: "food-abcd", label: "Food", color: "#123456", bgColor: "#12345620", icon: "Tag" };
const input = (over: Partial<RuleInput> = {}): RuleInput => ({
  remark: "Rent",
  amount: "15000",
  category: "food-abcd",
  frequency: "monthly",
  day: "5",
  date: "2026-03-10",
  active: true,
  ...over,
});
const ctx = { rule: null, categories: [food], uuid: () => "u1" };

describe("buildRecurringRule", () => {
  test("builds a monthly rule", () => {
    const r = buildRecurringRule(input(), ctx);
    expect(r).toMatchObject({ rule: { id: "u1", amount: 15000, day: 5, frequency: "monthly", remark: "Rent", active: true } });
  });
  test("amount limits", () => {
    expect(buildRecurringRule(input({ amount: "0" }), ctx)).toHaveProperty("error");
    expect(buildRecurringRule(input({ amount: "abc" }), ctx)).toHaveProperty("error");
    expect(buildRecurringRule(input({ amount: String(MAX_ENTRY_AMOUNT + 1) }), ctx)).toHaveProperty("error");
    expect(buildRecurringRule(input({ amount: String(MAX_ENTRY_AMOUNT) }), ctx)).toHaveProperty("rule");
  });
  test("day must be 1 to 31", () => {
    expect(buildRecurringRule(input({ day: "0" }), ctx)).toHaveProperty("error");
    expect(buildRecurringRule(input({ day: "32" }), ctx)).toHaveProperty("error");
    expect(buildRecurringRule(input({ day: "31" }), ctx)).toHaveProperty("rule");
  });
  test("non-monthly needs a date and anchors to it", () => {
    expect(buildRecurringRule(input({ frequency: "weekly", date: "" }), ctx)).toHaveProperty("error");
    const r = buildRecurringRule(input({ frequency: "weekly", date: "2026-03-10" }), ctx);
    expect(r).toMatchObject({ rule: { day: 10, frequency: "weekly" } });
  });
  test("a category not in the list is an error; empty list says add one", () => {
    expect(buildRecurringRule(input({ category: "nope" }), ctx)).toEqual({ error: "Pick a category." });
    expect(buildRecurringRule(input(), { ...ctx, categories: [] })).toEqual({ error: "Add a category first." });
  });
  test("an existing rule in a hidden category can still be edited", () => {
    const old: RecurringExpense = { id: "old", category: "internet", amount: 1, day: 1, remark: "Net", frequency: "monthly", active: true, createdAt: 5 };
    const r = buildRecurringRule(input({ category: "internet" }), { rule: old, categories: [food] });
    expect(r).toMatchObject({ rule: { id: "old", category: "internet", createdAt: 5 } });
  });
  test("an empty remark falls back to the category label", () => {
    expect(buildRecurringRule(input({ remark: "  " }), ctx)).toMatchObject({ rule: { remark: "Food" } });
  });
});
