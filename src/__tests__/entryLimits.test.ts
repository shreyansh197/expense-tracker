/// <reference types="jest" />
import { entryProblem, MAX_ENTRY_AMOUNT, MAX_REMARK_LENGTH } from "@/lib/entryLimits";
import { syncCommitSchema } from "@/lib/validators";
import { readSource } from "./helpers/contractAssertions";

const W = "11111111-1111-4111-8111-111111111111";
const ID = "22222222-2222-4222-8222-222222222222";
const commit = (data: Record<string, unknown>) =>
  syncCommitSchema.safeParse({
    workspaceId: W,
    mutations: [{ table: "expenses", operation: "upsert", id: ID, data, idempotencyKey: "k" }],
  }).success;

describe("entryProblem", () => {
  test("limits match the server's", () => {
    expect(MAX_ENTRY_AMOUNT).toBe(10_000_000);
    expect(MAX_REMARK_LENGTH).toBe(255);
  });
  test("amount bounds", () => {
    expect(entryProblem({ amount: 99_999_999 })).not.toBeNull();
    expect(entryProblem({ amount: 10_000_001 })).not.toBeNull();
    expect(entryProblem({ amount: 10_000_000 })).toBeNull();
    expect(entryProblem({ amount: Number.NaN })).not.toBeNull();
    expect(entryProblem({ amount: 0 })).not.toBeNull();
    expect(entryProblem({ amount: 0.01 })).toBeNull();
  });
  test("note length", () => {
    expect(entryProblem({ remark: "x".repeat(300) })).not.toBeNull();
    expect(entryProblem({ remark: "x".repeat(255) })).toBeNull();
    expect(entryProblem({ remark: null })).toBeNull();
  });
  test("a day that is not in the month", () => {
    expect(entryProblem({ day: 29, month: 2, year: 2027 })).not.toBeNull();
    expect(entryProblem({ day: 29, month: 2, year: 2028 })).toBeNull();
    expect(entryProblem({ day: 31 })).toBeNull(); // a partial edit cannot be judged
  });
});

describe("whatever entryProblem accepts, the server accepts", () => {
  const base = { category: "food", day: 1, month: 1, year: 2026 };
  const amounts = [0, 0.005, 0.01, 1, 99.99, 1_00_000, 9_999_999.99, 10_000_000, 10_000_001, 99_999_999, Number.NaN];
  const remarks = [undefined, "", "a", "x".repeat(255), "x".repeat(256), "x".repeat(300)];
  const dates = [
    { day: 1, month: 1, year: 2026 },
    { day: 31, month: 4, year: 2026 },
    { day: 29, month: 2, year: 2027 },
    { day: 29, month: 2, year: 2028 },
    { day: 31, month: 12, year: 2026 },
  ];
  test("grid", () => {
    for (const amount of amounts)
      for (const remark of remarks)
        for (const d of dates) {
          const row = { ...base, ...d, amount, remark };
          if (entryProblem(row) === null) expect(commit(row)).toBe(true);
        }
  });
});

describe("form wiring", () => {
  test("the form caps the note and the keypad", () => {
    const src = readSource("components/home/MorphExpenseForm.tsx");
    expect(src.match(/maxLength=\{MAX_REMARK_LENGTH\}/g)).toHaveLength(2);
    expect(src).toContain("> MAX_ENTRY_AMOUNT");
  });
  test("add and update refuse what the server would", () => {
    const src = readSource("hooks/useExpenses.ts");
    expect(src.match(/entryProblem\(/g)?.length).toBe(2);
  });
});
