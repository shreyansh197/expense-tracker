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
