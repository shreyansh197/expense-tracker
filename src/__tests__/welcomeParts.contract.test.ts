/// <reference types="jest" />
import { readSource, stripComments, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * The sign-in experience's decorative pieces. Both are hidden from screen
 * readers, which is only correct if whatever they decorate carries the meaning.
 */
describe("welcome — odometer", () => {
  const src = readSource("components/welcome/Odometer.tsx");
  const signIn = readSource("components/welcome/SignInScreen.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is hidden, and the sign-in screen speaks the figure instead", () => {
    expect(src).toContain('aria-hidden="true"');
    expect(signIn).toContain("<Odometer");
    expect(signIn).toContain("es-sr-only");
  });
});

describe("welcome — ink graphics", () => {
  const src = readSource("components/welcome/graphics.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("every drawing is hidden from screen readers", () => {
    const code = stripComments(src);
    const svgs = code.match(/<svg\b[^>]*>/g) ?? [];
    expect(svgs.length).toBeGreaterThan(0);
    for (const svg of svgs) expect(svg).toContain('aria-hidden="true"');
  });
});

/**
 * The sign-in flow, readable in both themes. Every figure below was measured:
 * the old --rule edges were 1.39:1 against the page in light and dark alike,
 * so empty inputs read as floating labels and the day marks all but vanished.
 */
describe("welcome — sign-in screen, legible in light and dark", () => {
  const src = readSource("components/welcome/SignInScreen.tsx");
  const demo = readSource("components/welcome/demo.ts");
  const css = readSource("components/paper/paper.css");

  test("control edges use --edge, defined per theme (3:1 or better on page and card)", () => {
    // The token blocks also serve the dock, which lives outside .es-home.
    expect(css).toMatch(/\.es-home,\n\.es-dock-host \{[\s\S]*?--edge: #857e70;/);
    expect(css).toMatch(/:root\.dark \.es-home,\n:root\.dark \.es-dock-host \{[\s\S]*?--edge: #7a7466;/);
    expect(css).toMatch(/\.es-field-line \{\s*border-bottom: 1\.5px solid var\(--edge\);/);
  });

  test("the day marks are drawn in --edge and explained by a key", () => {
    const rings = src.slice(src.indexOf("function MonthRings"));
    expect(rings).not.toContain("var(--rule)");
    expect(rings).toContain('"2px solid var(--edge)"');
    expect(rings).toContain("GONE");
    expect(rings).toContain("TO GO");
    // the visual gaps are not text; separators keep the key readable aloud
    expect(rings).toContain('<span className="es-sr-only">, </span>');
  });

  test("an empty field shows the example, marked E.G., never ₹0 a day", () => {
    expect(src).toContain("daily.income > 0 ? { rest: daily.budget, perDay: daily.perDay } : null");
    expect(src).toContain("example={exampleDaily.perDay}");
    expect(src).toContain("placeholder={INCOME_EXAMPLE[cc] ?? INCOME_EXAMPLE.INR}");
    expect(readSource("components/welcome/IncomeWorking.tsx")).toContain("E.G. {symbol}");
  });

  test("no suggested amounts: nothing the person did not set is offered as an anchor", () => {
    expect(src).not.toContain("BUDGET_PRESETS");
    expect(src).not.toContain("Suggested monthly budgets");
    expect(src).not.toContain("OR START FROM");
    expect(demo).not.toContain("BUDGET_PRESETS");
  });

  test("the postmark can't run under the headline at any width", () => {
    expect(src).toContain('shapeOutside: "circle(50%)"');
    expect(src).not.toMatch(/position: "absolute", right: 14, top: 30/);
  });

  test("try-it chips are tinted, not solid slabs", () => {
    expect(src).toContain("color-mix(in srgb, ${d.tint} 16%, var(--card))");
    expect(demo).not.toContain("ON_TINT");
  });

  test("email comes first; the optional name comes last", () => {
    const form = src.slice(src.indexOf('<Field label="Email" type="email"'));
    expect(form.indexOf("<PasswordField")).toBeLessThan(form.indexOf('label="Your name (optional)"'));
  });

  test("Terms and Privacy look like links", () => {
    expect((src.match(/textDecoration: "underline", textUnderlineOffset: 2/g) ?? []).length).toBe(2);
  });

  test("in dark, the sheet's torn edge is traced so it lifts off the page", () => {
    expect(css).toMatch(/:root\.dark \.es-sheet-panel \{\s*filter: drop-shadow\(0 -1px 0 var\(--edge\)\);/);
  });
});
