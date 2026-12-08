/// <reference types="jest" />
import { autoMapHeaders, convertRow, parseCSV } from "@/lib/csvImport";
import { fingerprint, splitDuplicates, spanLabel, toCopyCSV, withDateColumn } from "@/lib/dataCopy";
import { committedPerMonth, isFloating, monthlyEquivalent, nextOccurrence, schedule } from "@/lib/recurring";
import type { RecurringExpense } from "@/types";

const LABELS: Record<string, string> = { groceries: "Groceries", transport: "Transport", miscellaneous: "Miscellaneous" };
const label = (id: string) => LABELS[id] ?? id;

describe("a copy goes out and comes back unchanged", () => {
  const rows = [
    { year: 2026, month: 12, day: 8, category: "groceries", amount: 250.5, remark: "Bread, eggs", createdAt: 2 },
    { year: 2026, month: 3, day: 1, category: "transport", amount: 90, remark: '=HYPERLINK("x")', createdAt: 1 },
  ];
  const csv = toCopyCSV(rows, label, "INR");

  test("it is a file Excel on Windows reads, oldest first", () => {
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("\r\n");
    const lines = csv.replace(/^﻿/, "").trim().split("\r\n");
    expect(lines[0]).toBe("Date,Category,Amount,Currency,Note");
    expect(lines[1].startsWith("2026-03-01")).toBe(true);
  });

  test("a note that looks like a formula cannot run as one", () => {
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });

  test("the importer maps every column of it without being told", () => {
    const parsed = parseCSV(csv);
    const mapping = autoMapHeaders(Object.keys(parsed[0]));
    expect(Object.values(mapping).sort()).toEqual(["amount", "category", "currency", "date", "remark"]);
    const back = parsed.map((r) => convertRow(r, mapping, LABELS));
    expect(back.every((r) => !r.error)).toBe(true);
    expect(back[1]).toMatchObject({ date: { year: 2026, month: 12, day: 8 }, category: "groceries", amount: 250.5, remark: "Bread, eggs", currency: "INR" });
  });
});

describe("bringing the same file in twice adds nothing", () => {
  const coffee = { year: 2026, month: 12, day: 8, category: "eat-out", amount: 40, remark: "Coffee" };

  test("matching is on day, category, amount to the paisa and note", () => {
    expect(fingerprint(coffee)).toBe(fingerprint({ ...coffee, remark: "  coffee " }));
    expect(fingerprint(coffee)).not.toBe(fingerprint({ ...coffee, amount: 40.01 }));
  });

  test("it counts: three coffees against two is one new one", () => {
    const { fresh, already } = splitDuplicates([coffee, coffee, coffee], [coffee, coffee]);
    expect(fresh).toHaveLength(1);
    expect(already).toHaveLength(2);
  });

  test("an empty ledger takes everything", () => {
    expect(splitDuplicates([coffee], []).fresh).toHaveLength(1);
  });
});

describe("the old monthly export still comes in", () => {
  test("Day, Month and Year become one Date the importer reads", () => {
    const raw = withDateColumn(parseCSV('Day,Month,Year,Category,Amount,Remark\n3,11,2026,"Groceries",420,"Veg"\n'));
    const row = convertRow(raw[0], autoMapHeaders(Object.keys(raw[0])), LABELS);
    expect(row.error).toBeUndefined();
    expect(row.date).toEqual({ year: 2026, month: 11, day: 3 });
    expect(row.amount).toBe(420);
  });

  test("a file that already has a Date column is left alone", () => {
    const raw = [{ date: "2026-01-02", day: "x", month: "y", year: "z" }];
    expect(withDateColumn(raw)).toBe(raw);
  });

  test("it says which months a copy covers", () => {
    expect(spanLabel([{ year: 2024, month: 3 }, { year: 2026, month: 12 }])).toBe("Mar 2024 – Dec 2026");
    expect(spanLabel([])).toBeNull();
  });
});

describe("repeating payments are counted per month, not per payment", () => {
  const rule = (o: Partial<RecurringExpense>): RecurringExpense => ({
    id: "r", category: "misc", amount: 12000, day: 20, remark: "", frequency: "monthly", active: true, createdAt: Date.UTC(2026, 0, 20), ...o,
  });

  test("a yearly payment is a twelfth of itself a month", () => {
    // The You page used to report a ₹12,000 yearly premium as ₹12,000 a month.
    expect(monthlyEquivalent(rule({ frequency: "annual" }))).toBe(1000);
    expect(monthlyEquivalent(rule({ amount: 300, frequency: "weekly" }))).toBe(1300);
    expect(committedPerMonth([rule({ frequency: "annual" }), rule({ amount: 500, active: false })])).toBe(1000);
  });

  test("a non-monthly rule with no start date is flagged, a monthly one is not", () => {
    // The old manager saved createdAt: 0, and a yearly rule with no anchor
    // matched — and was logged — every month.
    expect(isFloating(rule({ frequency: "annual", createdAt: 0 }))).toBe(true);
    expect(isFloating(rule({ frequency: "monthly", createdAt: 0 }))).toBe(false);
    expect(nextOccurrence(rule({ frequency: "annual", createdAt: 0 }))).toBeNull();
  });

  test("the date asked for becomes the anchor, at noon", () => {
    const s = schedule("annual", { date: new Date(2027, 2, 20) });
    expect(s.day).toBe(20);
    expect(new Date(s.createdAt).getHours()).toBe(12);
    const next = nextOccurrence(rule({ frequency: "annual", ...s }), new Date(2026, 11, 8));
    expect(next && [next.getFullYear(), next.getMonth() + 1, next.getDate()]).toEqual([2027, 3, 20]);
  });

  test("a monthly rule keeps the start it already had", () => {
    expect(schedule("monthly", { day: 5 }, 123).createdAt).toBe(123);
  });
});
