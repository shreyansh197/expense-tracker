/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for RecoveryOffer (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("RecoveryOffer contract", () => {
  const src = readSource("components/you/RecoveryOffer.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the RecoveryOffer component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+RecoveryOffer\b/);
  });

  test("each Bring back button names the item it restores", () => {
    expect(src).toContain("label={`Bring back ${f.label}`}");
  });

  test("shows nothing when nothing is missing", () => {
    expect(src).toContain("if (found.length === 0) return null;");
  });
});
