/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for ComingUp (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("ComingUp contract", () => {
  const src = readSource("components/home/ComingUp.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the ComingUp component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+ComingUp\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain("aria-label=\"Coming up\"");
    // Each bill reads as one line: what, how much, when.
    expect(src).toContain("aria-label={`${b.name}, ${formatCurrency(b.amount)}, ${when(b.day)}`}");
  });

  test("a bill opens its day's receipt, the same as its ring", () => {
    expect(src).toContain("onClick={() => onPick(b.day)}");
  });

  test("only bills still to come, in date order, added up safely", () => {
    expect(src).toContain(".filter(([d]) => d >= today)");
    expect(src).toContain(".sort(([a], [b]) => a - b)");
    expect(src).toContain("sumMoney(");
  });

  test("an iPad receipt: hidden on a phone, where the rings say it", () => {
    const css = readSource("components/paper/paper.css");
    expect(src).toContain('className="es-coming');
    expect(css).toMatch(/\.es-coming \{\s*display: none;/);
  });
});

describe("iPad layout", () => {
  const css = readSource("components/paper/paper.css");
  const tier = readSource("hooks/useLayoutTier.ts");
  const home = readSource("components/home/HomeScreen.tsx");

  test("the steps are the window's width, the same in code and in CSS", () => {
    expect(tier).toContain("{ tablet: 700, desk: 1000, wide: 1300 }");
    expect(css).toContain("@media (min-width: 700px)");
    expect(css).toContain("@media (min-width: 1000px)");
    // The server draws the phone; nothing guesses a device.
    expect(tier).toContain('() => "phone"');
  });

  test("the dock stands at the left edge from 1000 up, and stops tucking", () => {
    const desk = css.slice(css.indexOf("@media (min-width: 1000px)"));
    expect(desk).toContain("flex-direction: column;");
    expect(desk).toContain("--p: 0 !important;");
    expect(readSource("components/home/HomeDock.tsx")).toContain('className="es-dock-ring"');
  });

  test("Today on a phone is the same column it always was", () => {
    // The wrappers draw no box below 1000.
    expect(css).toMatch(/\.es-today-main,\s*\.es-today-side \{\s*display: contents;/);
    // Day amounts and Coming up need the landscape room: in portrait Today
    // fits one screen, the way the iPad mini board draws it.
    expect(home).toContain("roomy={standing}");
  });
});
