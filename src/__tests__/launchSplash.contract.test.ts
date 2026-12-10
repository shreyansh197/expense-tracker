/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for LaunchSplash (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("LaunchSplash contract", () => {
  const src = readSource("components/app/LaunchSplash.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the LaunchSplash component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+LaunchSplash\b/);
  });

  test("exposes its semantic roles", () => {
    expect(src).toContain("role=\"status\"");
  });

  test("exposes state to assistive technology", () => {
    expect(src).toContain("aria-live=");
  });

  test("its first frame is the iOS launch image: the empty ring, centred, the same size", () => {
    expect(src).toContain("export const SPLASH_RING_PX = 150;");
    expect(src).toContain("p={drawing ? month.p : 0}");
    const gen = readSource("../scripts/gen-icons.js");
    expect(gen).toContain("const ringPx = 150 * scale;");
    expect(gen).toContain("const x = (w - ringPx) / 2;");
  });
  test("lands on the screen's mark, or fades if there is none", () => {
    // The first mark on screen: Today's header on a phone, the head of the
    // standing dock on an iPad, where the header's is hidden.
    expect(src).toContain('document.querySelectorAll<HTMLElement>("[data-es-mark-target]")');
    expect(src).toContain("el.getBoundingClientRect().width > 0");
    expect(src).toContain('setPhase("fade")');
    expect(src).toContain("window.dispatchEvent(new Event(SPLASH_LANDED))");
  });
  test("only on a launch, not on pages reached from a link", () => {
    expect(src).toContain('new Set(["/", "/analytics", "/business", "/settings"])');
  });
  test("respects reduced motion", () => {
    expect(src).toContain('matchMedia?.("(prefers-reduced-motion: reduce)")');
  });
  test("is mounted once, at the root, and the theme is set before the first paint", () => {
    expect(readSource("app/providers.tsx")).toContain("<LaunchSplash />");
    expect(readSource("app/layout.tsx")).toContain('id="theme-init"');
    expect(readSource("app/layout.tsx")).toContain("startupImage: launchImages.map");
  });
});
