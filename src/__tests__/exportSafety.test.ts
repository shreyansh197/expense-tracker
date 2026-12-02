/// <reference types="jest" />

import { createExpenseSpreadsheet, csvTextField, escapeHtml, neutralizeFormula } from "@/lib/exportSafety";
import { unzipSync, strFromU8 } from "fflate";

describe("escapeHtml", () => {
  test("neutralises every HTML metacharacter", () => {
    expect(escapeHtml(`<img src=x onerror="alert('x')">&`)).toBe(
      "&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;",
    );
  });

  test("never leaves a raw angle bracket or quote behind", () => {
    const hostile = ["<script>alert(1)</script>", "\"><svg/onload=alert(1)>", "'-alert(1)-'", "</td><td>"];
    for (const input of hostile) expect(escapeHtml(input)).not.toMatch(/[<>"']/);
  });

  test("handles null, undefined and numbers", () => {
    expect(escapeHtml(null)).toBe("");
    expect(escapeHtml(undefined)).toBe("");
    expect(escapeHtml(12.5)).toBe("12.5");
  });
});

describe("spreadsheet formula injection", () => {
  test.each(["=HYPERLINK(\"http://evil\")", "+1+1", "-2+3", "@SUM(A1)", "\t=1", "\r=1"])(
    "prefixes %j so it is read as text",
    (input) => {
      expect(neutralizeFormula(input).startsWith("'")).toBe(true);
    },
  );

  test("leaves ordinary text untouched", () => {
    for (const text of ["Groceries", "Lunch = pizza", "a-b", "100", ""]) {
      expect(neutralizeFormula(text)).toBe(text);
    }
  });

  test("Excel export preserves numeric amounts and stores hostile formulas as text", async () => {
    const blob = await createExpenseSpreadsheet([{
      year: 2025, month: 3, day: 1, category: "groceries",
      amount: 123.5, currency: "INR", remark: "=HYPERLINK(\"https://example.test\")", isRecurring: false,
    }], () => "+1+1", "USD", "March 2025");
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const worksheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
    const strings = strFromU8(files["xl/sharedStrings.xml"]);
    expect(worksheet).toContain("<v>123.5</v>");
    expect(worksheet).not.toContain("<f");
    expect(strings).toContain("2025-03-01");
    expect(strings).toContain("+1+1");
    expect(strings).toContain("HYPERLINK");
  });

  test("csvTextField quotes, escapes embedded quotes and defuses formulas", () => {
    expect(csvTextField('say "hi"')).toBe('"say ""hi"""');
    expect(csvTextField("=cmd|' /C calc'!A0")).toBe(`"'=cmd|' /C calc'!A0"`);
  });
});
