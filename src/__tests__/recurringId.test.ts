/// <reference types="jest" />
import { occurrenceId } from "@/lib/recurringId";
import { syncCommitSchema } from "@/lib/validators";
import { readSource } from "./helpers/contractAssertions";

const W = "11111111-1111-4111-8111-111111111111";
const R = "rent-rule-1";

describe("occurrenceId", () => {
  test("is deterministic", async () => {
    expect(await occurrenceId(W, R, 2026, 12, 1)).toBe(await occurrenceId(W, R, 2026, 12, 1));
  });
  test("differs per day, month, rule and workspace", async () => {
    const base = await occurrenceId(W, R, 2026, 12, 1);
    const others = await Promise.all([
      occurrenceId(W, R, 2026, 12, 2),
      occurrenceId(W, R, 2026, 11, 1),
      occurrenceId(W, R, 2027, 12, 1),
      occurrenceId(W, "other-rule", 2026, 12, 1),
      occurrenceId("22222222-2222-4222-8222-222222222222", R, 2026, 12, 1),
    ]);
    for (const o of others) expect(o).not.toBe(base);
    expect(new Set(others).size).toBe(others.length);
  });
  test("is a valid version-5 UUID the sync schema accepts", async () => {
    const id = await occurrenceId(W, R, 2026, 12, 1);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    const ok = syncCommitSchema.safeParse({
      workspaceId: W,
      mutations: [{ table: "expenses", operation: "upsert", id, data: { amount: 10, category: "rent", day: 1, month: 12, year: 2026 }, idempotencyKey: "k" }],
    });
    expect(ok.success).toBe(true);
  });
});

describe("wiring", () => {
  test("recurring logging uses the occurrence id", () => {
    expect(readSource("hooks/useRecurringExpenses.ts")).toContain("occurrenceId(");
  });
  test("addExpense takes a fixed id and skips one that exists", () => {
    const src = readSource("hooks/useExpenses.ts");
    expect(src).toContain("opts?: { id?: string }");
    expect(src).toContain("opts?.id ?? generateUUID()");
    expect(src).toContain("db.expenses.get(id)");
  });
});

describe("fixed ids need a real pull", () => {
  test("recurring logging passes the fixed id only after a successful pull", () => {
    const src = readSource("hooks/useRecurringExpenses.ts");
    expect(src).toContain("getSyncCounters().lastPullAt > 0");
    expect(src).toContain("wid && pulledOk ? { id: await occurrenceId(");
  });
});
