/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for MonthDesk (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("MonthDesk contract", () => {
  const src = readSource("components/month/MonthDesk.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the MonthDesk component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+MonthDesk\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain("aria-label=\"Spending this month against the budget\"");
    expect(src).toContain("aria-label=\"Where it went\"");
    expect(src).toContain("aria-label=\"Categories\"");
  });

  test("exposes its semantic roles", () => {
    expect(src).toContain("role=\"radiogroup\"");
    expect(src).toContain("role=\"radio\"");
  });

  test("exposes state to assistive technology", () => {
    expect(src).toContain("aria-checked=");
  });
});

describe("Month on an iPad", () => {
  const desk = readSource("components/month/MonthDesk.tsx");
  const screen = readSource("components/month/MonthScreen.tsx");

  test("on any iPad, portrait included, the overview is the hill and the strip", () => {
    expect(screen).toContain('const roomy = useLayoutTier() !== "phone";');
    expect(screen).toContain('segment === "overview" && roomy ?');
    expect(desk).toContain("<MonthHill");
  });

  test("the strip is one radio group of categories, sized by share", () => {
    expect(desk).toContain('role="radiogroup" aria-label="Categories"');
    expect(desk).toContain('role="radio"');
    expect(desk).toContain("aria-checked={on}");
    expect(desk).toContain("flex: `${Math.max(c.share, 0.025)} 1 0`");
  });

  test("what it says about a category is only what the entries say", () => {
    expect(desk).toContain("The biggest:");
    expect(desk).toContain("of it recurring");
    expect(desk).toContain("No cap · the bar is its share of the month");
  });

  test("nothing from the phone is lost: the lists follow, two-up", () => {
    for (const c of ["<CategoryLedger", "<StoodOut", "<MonthRidge"]) expect(desk).toContain(c);
  });
});
