/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for MonthRing (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("MonthRing contract", () => {
  const src = readSource("components/paper/MonthRing.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the MonthRing component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+MonthRing\b/);
  });

  test("decoration unless it is given a name", () => {
    expect(src).toContain('label ? { role: "img", "aria-label": label } : { "aria-hidden": true as const }');
  });
});

describe("ringPaths", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { ringPaths, monthProgress } = require("@/components/paper/MonthRing");
  test("an empty month is all dots; a full one is all rule", () => {
    expect(ringPaths(0).solid).toBe("");
    expect(ringPaths(0).rest).not.toBe("");
    expect(ringPaths(1).rest).toBe("");
  });
  test("today sits where the month has reached: a quarter is three o'clock", () => {
    const [x, y] = ringPaths(0.25).dot;
    expect(x).toBeCloseTo(88, 0);
    expect(y).toBeCloseTo(50, 0);
  });
  test("day 9 of December is 9/31", () => {
    expect(monthProgress(new Date(2026, 11, 9))).toEqual({ p: 9 / 31, day: 9, days: 31 });
  });
});
