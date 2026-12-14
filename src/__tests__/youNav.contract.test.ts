/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for YouNav (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("YouNav contract", () => {
  const src = readSource("components/you/YouNav.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the YouNav component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+YouNav\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain("aria-label=\"You\"");
  });

  test("exposes state to assistive technology", () => {
    expect(src).toContain("aria-current=");
  });
});

describe("settings on an iPad: split view", () => {
  const nav = readSource("components/you/YouNav.tsx");
  const sub = readSource("components/you/SubScreen.tsx");
  const dock = readSource("components/home/HomeDock.tsx");
  const you = readSource("components/you/YouScreen.tsx");

  test("the You list stays on the left, the open setting marked", () => {
    expect(sub).toContain('const split = useStandingDock() && back === "/settings" && !onClose;');
    expect(sub).toContain("{split && <YouNav />}");
    expect(nav).toContain('aria-current={on ? "page" : undefined}');
  });

  test("the dock stands beside a setting too, with You lit", () => {
    expect(dock).toContain('(standing && (pathname.startsWith("/settings/") || SPLIT_ROUTES.includes(pathname)))');
    expect(dock).toContain('(l.href === "/settings" && pathname.startsWith("/settings/"))');
  });

  test("You itself: the card on the left, the settings on the right", () => {
    expect(you).toContain('className="es-you-side"');
    expect(you).toContain('className="es-you-list"');
    const css = readSource("components/paper/paper.css");
    expect(css).toMatch(/\.es-you-side,\s*\.es-you-list \{\s*display: contents;/);
  });
});

describe("forms on an iPad: a centred sheet", () => {
  test("from 700 wide the sheet comes up in the middle, not from the bottom edge", () => {
    const css = readSource("components/paper/paper.css");
    const block = css.slice(css.indexOf("iPad forms: a centred sheet"));
    expect(block).toContain("transform: translate(-50%, -50%);");
    expect(block).toContain("animation-name: es-sheet-pop;");
  });
});
