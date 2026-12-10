/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for MonthHill (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("MonthHill contract", () => {
  const src = readSource("components/month/MonthHill.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the MonthHill component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+MonthHill\b/);
  });

  test("exposes its semantic roles", () => {
    expect(src).toContain("role=\"img\"");
  });
});

describe("the hill", () => {
  const hill = readSource("components/month/MonthHill.tsx");

  test("solid is what happened; dotted from today is the forecast", () => {
    expect(hill).toContain('strokeDasharray="3 6"');
    expect(hill).toContain('className="es-hill-line"');
  });

  test("the dotted line ends on the 'heading for' figure", () => {
    // The projection is spread over the days left, with bills on their days.
    expect(hill).toContain("forecast.discretionaryToCome / left");
    expect(hill).toContain("getPlannedByDay(");
  });

  test("the wedge is the likely range, not a promise", () => {
    expect(hill).toContain("Y(forecast.high)");
    expect(hill).toContain("Y(forecast.low)");
  });

  test("drawn to its box, never stretched, and described for a screen reader", () => {
    expect(hill).toContain("new ResizeObserver(");
    expect(hill).toContain("aria-label={description}");
  });
});
