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
    // The desk layouts are for landscape only: a 13-inch iPad in portrait
    // is 1024 wide but gets the one-column layout.
    expect(tier).toContain('const LANDSCAPE = "(orientation: landscape)";');
    expect(css).toContain("@media (min-width: 1000px) and (orientation: landscape)");
    expect(css).not.toMatch(/@media \(min-width: 1000px\) \{/);
    // The server draws the phone; nothing guesses a device.
    expect(tier).toContain('() => "phone"');
  });

  test("the dock stands at the left edge from 1000 up, and stops tucking", () => {
    const desk = css.slice(css.indexOf("@media ((min-width: 1000px) and (orientation: landscape))"));
    expect(desk).toContain("flex-direction: column;");
    expect(desk).toContain("--p: 0 !important;");
    expect(readSource("components/home/HomeDock.tsx")).toContain('className="es-dock-ring"');
  });

  test("Today on a phone is the same column it always was", () => {
    // The wrappers draw no box below 1000.
    expect(css).toMatch(/\.es-today-main,\s*\.es-today-side \{\s*display: contents;/);
    // Every iPad prints the day amounts; the receipt is as tall as its
    // lines, and Coming up shows in portrait only on the tallest iPads.
    expect(home).toContain('roomy={tier !== "phone"}');
    expect(home).toContain('grow={tier === "phone"}');
    expect(css).toContain("@media (min-width: 700px) and (orientation: portrait) and (min-height: 1250px)");
  });
});

describe("iPad portrait uses the width without stretching the phone", () => {
  const css = readSource("components/paper/paper.css");
  test("Work's slips and You's settings go two-up", () => {
    expect(readSource("components/work/WorkScreen.tsx")).toContain("`${enter} es-work-list`");
    expect(readSource("components/you/YouScreen.tsx")).toContain("`${enter} es-you es-you-col`");
    expect(css).toContain(".es-work-list .es-stagger > .es-slip-ledger");
    expect(css).toMatch(/\.es-you-col \.es-you-list \{\s*display: block;\s*columns: 2;/);
  });
  test("sign-in stacks the brand above the receipt card", () => {
    expect(readSource("components/welcome/SignInScreen.tsx")).toContain('tier === "tablet" ? "es-home es-auth-stack"');
    expect(css).toContain(".es-auth-stack > main {");
  });
  test("the big amount in the log form is not shrunk by the iOS no-zoom rule", () => {
    // Still !important over the iOS rule; sized by width and height now.
    expect(css).toMatch(/\.es-amount-input \{[^}]*font-size: clamp\(56px, min\(11vw, 15vh\), 132px\) !important;/);
  });
});

describe("iPad landscape fits one screen at every size", () => {
  const css = readSource("components/paper/paper.css");
  const cal = readSource("components/home/BubbleCalendar.tsx");
  test("Today is exactly the window's height; the bills scroll inside their receipt", () => {
    expect(css).toMatch(/\.es-sheet\.es-today \{[^}]*flex: none;[^}]*height: 100dvh;[^}]*grid-template-rows: minmax\(0, 1fr\);/);
    expect(css).toMatch(/\.es-coming > div:last-child \{[^}]*overflow-y: auto;/);
  });
  test("short windows (iPad mini, 11-inch) get a tighter calendar", () => {
    expect(readSource("hooks/useLayoutTier.ts")).toContain('const SHORT = "(max-height: 860px)";');
    expect(cal).toContain("const ROOMY_SHORT = { dotMin: 24, dotMax: 38, ringMin: 26 };");
    expect(cal).toContain('gridAutoRows: short ? "minmax(58px, 1fr)" : "minmax(84px, 1fr)"');
  });
  test("the sign-in drawing only takes the room left, so the buttons always show", () => {
    const shortBlock = css.slice(css.indexOf("(orientation: landscape) and (max-height: 860px)"));
    expect(shortBlock).toMatch(/\.es-auth-split \.es-auth-art \{\s*min-height: 0;\s*flex: 1 1 0;\s*overflow: hidden;/);
  });
});
