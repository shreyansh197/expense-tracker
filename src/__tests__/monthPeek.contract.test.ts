/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for MonthPeek (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("MonthPeek contract", () => {
  const src = readSource("components/home/MonthPeek.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the MonthPeek component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+MonthPeek\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain("aria-label=\"The month at a glance\"");
  });
});

describe("Today's month peek", () => {
  const peek = readSource("components/home/MonthPeek.tsx");
  const home = readSource("components/home/HomeScreen.tsx");

  test("only on the widest iPads, so smaller screens never read the month twice", () => {
    expect(home).toContain('{tier === "wide" && <MonthPeek');
  });

  test("the small hill, where it is heading, and the top three", () => {
    expect(peek).toContain("<MonthHill ledger={ledger} formatCurrency={formatCurrency} compact />");
    expect(peek).toContain("categories.slice(0, 3)");
    expect(peek).toContain('href="/analytics"');
  });
});
