/// <reference types="jest" />

import { convertRow, parseCSV, type MappedField } from "@/lib/csvImport";

const catMap = { groceries: "Groceries", miscellaneous: "Miscellaneous" };
const mapping: Record<string, MappedField> = {
  date: "date",
  amount: "amount",
  category: "category",
  remark: "remark",
  currency: "currency",
};
const convert = (raw: Record<string, string>) => convertRow(raw, mapping, catMap);

describe("parseCSV — structural edge cases", () => {
  test("empty fields keep later columns aligned", () => {
    const [row] = parseCSV("date,amount,category,remark\n2025-01-05,,groceries,note");
    expect(row).toEqual({ date: "2025-01-05", amount: "", category: "groceries", remark: "note" });
  });

  test("a trailing empty field is preserved as empty", () => {
    const [row] = parseCSV("date,amount,remark\n2025-01-05,100,");
    expect(row.remark).toBe("");
    expect(row.amount).toBe("100");
  });

  test("quoted fields may contain escaped quotes and newlines", () => {
    const [row] = parseCSV('date,amount,remark\n2025-01-05,100,"line1\nline2 ""quoted"", end"');
    expect(row.remark).toBe('line1\nline2 "quoted", end');
  });

  test("a leading BOM does not corrupt the first header", () => {
    const [row] = parseCSV("\uFEFFdate,amount\n2025-01-05,100");
    expect(row).toHaveProperty("date", "2025-01-05");
  });

  test.each(["a,b,c\n1", "a,b,c\n1,2,3,4,5"])("rejects inconsistent column counts instead of dropping values", (text) => {
    expect(() => parseCSV(text)).toThrow("columns");
  });

  test("a large file parses quickly", () => {
    const body = Array.from({ length: 50_000 }, (_, i) => `2025-01-05,${i + 1},groceries,"item ${i}"`).join("\n");
    const start = Date.now();
    expect(parseCSV(`date,amount,category,remark\n${body}`)).toHaveLength(50_000);
    expect(Date.now() - start).toBeLessThan(2_000);
  });

  test.each(['a,b\n"unterminated,field\nnext', 'a,a\n1,2', 'a,,b\n1,2,3', 'a,b\n"closed"junk,2'])("rejects malformed CSV explicitly", (text) => {
    expect(() => parseCSV(text)).toThrow();
  });

  test("reserved object property names remain ordinary column values", () => {
    expect(parseCSV("__proto__,amount\nnote,10")[0]).toHaveProperty("__proto__", "note");
  });
});

describe("convertRow — values the server would reject are flagged, not imported", () => {
  const ok = { date: "2025-03-15", amount: "100", category: "groceries", remark: "x", currency: "INR" };

  test.each([
    ["month 13", "2025-13-01"],
    ["day 45", "2025-03-45"],
    ["Feb 30", "2025-02-30"],
    ["year 1999", "1999-05-05"],
    ["year 2101", "2101-05-05"],
    ["year 99999", "99999-05-05"],
    ["rolled-over timestamp", "2025-02-30T00:00:00"],
    ["rolled-over named month", "February 30 2025"],
  ])("rejects an impossible date (%s)", (_name, date) => {
    expect(convert({ ...ok, date }).error).toContain("Invalid date");
  });

  test("still reads a US-style MM/DD/YYYY date correctly", () => {
    expect(convert({ ...ok, date: "03/15/2025" }).date).toEqual({ day: 15, month: 3, year: 2025 });
  });

  test("flags a missing mapped amount instead of silently skipping it", () => {
    expect(convert({ ...ok, amount: "" }).error).toContain("Amount is required");
  });

  test.each(["-50", "(50)", "₹-50", "−50"])("treats %s as a negative amount error, not +50", (amount) => {
    const row = convert({ ...ok, amount });
    expect(row.amount).toBeUndefined();
    expect(row.error).toContain("Invalid amount");
  });

  test.each(["abc", "1.2.3", "10000000.01", "99999999999999999999999", "0.001"])(
    "rejects unusable amount %s without throwing",
    (amount) => {
      expect(() => convert({ ...ok, amount })).not.toThrow();
      expect(convert({ ...ok, amount }).error).toContain("Invalid amount");
    },
  );

  test("accepts the maximum amount and thousands separators", () => {
    expect(convert({ ...ok, amount: "10,000,000" }).amount).toBe(10_000_000);
    expect(convert({ ...ok, amount: "$1,234.50" }).amount).toBe(1234.5);
  });

  test("rounds to whole minor units", () => {
    expect(convert({ ...ok, amount: "12.345" }).amount).toBe(12.35);
  });

  test("flags over-long remarks rather than silently truncating them", () => {
    expect(convert({ ...ok, remark: "r".repeat(1000) }).error).toContain("Remark");
  });

  test("flags invalid supplied currency codes", () => {
    expect(convert({ ...ok, currency: "rupees" }).error).toContain("Invalid currency");
    expect(convert({ ...ok, currency: "US1" }).error).toContain("Invalid currency");
    expect(convert({ ...ok, currency: "eur" }).currency).toBe("EUR");
  });

  test.each(["12-3", "12abc34", "100-"])("rejects malformed amounts such as %s", (amount) => {
    expect(convert({ ...ok, amount }).error).toContain("Invalid amount");
  });
});

describe("convertRow with Miscellaneous hidden", () => {
  test("an unknown category lands in the first visible one", () => {
    const map = { groceries: "Groceries", transport: "Transport" };
    const row = convertRow({ date: "2025-03-15", amount: "100", category: "Leisure" }, { date: "date", amount: "amount", category: "category" } as Record<string, MappedField>, map);
    expect(row.category).toBe("groceries");
  });
});
