/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for NoticePage (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("NoticePage contract", () => {
  const src = readSource("components/paper/NoticePage.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the NoticePage component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+NoticePage\b/);
  });

  test("exposes state to assistive technology", () => {
    expect(src).toContain("aria-live=");
  });

  test("one headline per page, the art decorative", () => {
    expect(src).toContain('<h1 className="es-display es-notice-title">');
    expect(src).toContain("<Art name={art} />");
  });

  test("a wait is announced politely, not as a new page", () => {
    expect(src).toContain('role={busy ? "status" : undefined}');
    expect(src).toContain('aria-live={busy ? "polite" : undefined}');
  });

  test("buttons meet the 48px target", () => {
    expect(src).toContain("minHeight: 48");
  });
});
