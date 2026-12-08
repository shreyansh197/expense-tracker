/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for StickyReveal (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("StickyReveal contract", () => {
  const src = readSource("components/motion/StickyReveal.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the StickyReveal component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+StickyReveal\b/);
  });

  test("pins with a zero-height sticky rail so revealing never shifts the page", () => {
    expect(src).toContain("sticky top-0 z-[var(--z-sticky)] h-0");
  });

  test("animates in and out with tokenised variants", () => {
    expect(src).toContain("<AnimatePresence");
    expect(src).toContain("stickyReveal");
  });

  test("swaps movement for a cross-fade under reduced motion", () => {
    expect(src).toContain("useReducedMotion");
    expect(src).toContain("reducedMotion ? fadeUpReduced : stickyReveal");
  });

  // The compact money-spent bar belonged to the old dashboard Home. The
  // Home screen no longer has one: its hero scrolls away and the dock
  // carries the one thing that must stay reachable. The regression this
  // test guards (a bar appearing abruptly, with no animation) is still
  // worth pinning for the screens that do use StickyReveal.
  test("no screen snaps a sticky element in without StickyReveal", () => {
    for (const file of ["app/expenses/page.tsx", "components/dashboard/MonthSummaryHero.tsx"]) {
      expect(readSource(file)).not.toContain("sticky top-0 z-[var(--z-sticky)] backdrop-blur-md");
    }
  });

  test("Home's own header is a static landmark, not a pinned bar", () => {
    const home = readSource("components/home/HomeScreen.tsx");
    expect(home).toContain("<header");
    expect(home).not.toContain("StickyReveal");
  });
});
