/// <reference types="jest" />

import { csvTextField, neutralizeFormula } from "@/lib/exportSafety";
import { unzipSync, strFromU8 } from "fflate";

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

  test("csvTextField quotes, escapes embedded quotes and defuses formulas", () => {
    expect(csvTextField('say "hi"')).toBe('"say ""hi"""');
    expect(csvTextField("=cmd|' /C calc'!A0")).toBe(`"'=cmd|' /C calc'!A0"`);
  });
});
