/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for MonthBadge (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("MonthBadge contract", () => {
  const src = readSource("components/home/MonthBadge.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the MonthBadge component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+MonthBadge\b/);
  });

  test("is where the splash lands, and hidden until it does", () => {
    expect(src).toContain('data-es-mark-target=""');
    expect(src).toContain("useState(() => splashHasLanded())");
    expect(src).toContain("window.addEventListener(SPLASH_LANDED, on)");
  });
  test("names the month it shows", () => {
    expect(src).toContain("`Day ${today} of ${daysInMonth}`");
  });
  test("sits in Home's corner", () => {
    expect(readSource("components/home/HomeScreen.tsx")).toContain("<MonthBadge month={currentMonth}");
  });
});
