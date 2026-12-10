/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for LogAgain (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("LogAgain contract", () => {
  const src = readSource("components/home/LogAgain.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the LogAgain component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+LogAgain\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain("aria-label=\"Log again\"");
  });
});

describe("iPad: Log again and the wide log form", () => {
  const again = readSource("components/home/LogAgain.tsx");
  const home = readSource("components/home/HomeScreen.tsx");
  const form = readSource("components/home/MorphExpenseForm.tsx");

  test("Log again is the three latest different things, one tap each", () => {
    expect(again).toContain("if (out.length === 3) break;");
    expect(again).toContain("onClick={() => onRepeat(e)}");
    expect(home).toContain("<LogAgain ledger={ledger} onRepeat={handleRepeat} formatCurrency={formatCurrency} />");
  });

  test("from 700 wide the log form is one wide card, keypad beside the amount", () => {
    expect(form).toContain('const wide = useLayoutTier() !== "phone";');
    expect(form).toContain('width: "min(100% - 48px, 780px)"');
    expect(form).toContain("Apple Pencil? Write the amount right here.");
    // The amount is a real field, so Scribble and a keyboard can write in it.
    expect(form).toContain('aria-label="Amount"');
    expect(form).toContain("`Log ${symbol}${amountText} to ${label}`");
  });

  test("Return logs it, but not on a focused button; ⌘1–8 picks a category", () => {
    expect(form).toContain('e.key === "Enter" && !e.shiftKey && target?.tagName !== "BUTTON"');
    expect(form).toContain("(e.metaKey || e.ctrlKey) && /^[1-8]$/.test(e.key)");
  });
});

describe("iPad log form on a short landscape window", () => {
  const css = readSource("components/paper/paper.css");
  const form = readSource("components/home/MorphExpenseForm.tsx");
  test("the amount scales with the window's height as well as its width", () => {
    expect(css).toContain("font-size: clamp(56px, min(11vw, 15vh), 132px) !important;");
  });
  test("the left side scrolls inside the card rather than running under the Log button", () => {
    expect(form).toContain('className="es-log-left"');
    expect(css).toMatch(/\.es-log-left \{\s*min-height: 0;\s*overflow-y: auto;/);
  });
  test("very short windows drop the hint and slim the before-and-after box", () => {
    expect(css).toMatch(/@media \(max-height: 660px\) \{\s*\.es-log-hint \{\s*display: none;/);
  });
});
