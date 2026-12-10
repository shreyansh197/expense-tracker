/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for AuthDesk (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("AuthDesk contract", () => {
  const src = readSource("components/welcome/AuthDesk.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the AuthBrand component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+AuthBrand\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain("aria-label=\"ExpenStream\"");
    expect(src).toContain("aria-label=\"Getting started\"");
  });

  test("exposes state to assistive technology", () => {
    expect(src).toContain("aria-current=");
  });
});

describe("sign-in on an iPad", () => {
  const desk = readSource("components/welcome/AuthDesk.tsx");
  const signin = readSource("components/welcome/SignInScreen.tsx");
  const css = readSource("components/paper/paper.css");

  test("from the standing-dock width: the brand on the left, the step on a receipt", () => {
    expect(signin).toContain('step === "launch" ? "es-home" : standing ? "es-home es-auth-split"');
    expect(signin).toContain('{tier !== "phone" && step !== "launch" && <AuthBrand stage={stage} />}');
  });

  test("the mark is the app's own ring, and the step list says where you are", () => {
    expect(desk).toContain("<MonthRing p={p} size={168}");
    expect(desk).toContain('aria-current={now ? "step" : undefined}');
  });

  test("one drawing per step, all decorative", () => {
    for (const k of ['kind="budget"', 'kind="email"', 'kind="totp"', 'kind="forgot"']) expect(signin).toContain(k);
    expect(desk).toContain('className="es-auth-art" aria-hidden="true"');
  });

  test("the receipt's text is always readable: opacity set on every stop", () => {
    expect(css).toContain("0%, 6% { transform: translateY(-100%); opacity: 1; }");
  });

  test("the envelope draws the letter between the pocket and the flaps", () => {
    const i = (s: string) => desk.indexOf(s);
    expect(i("es-auth-flap-up")).toBeLessThan(i("es-auth-letter"));
    expect(i("es-auth-letter")).toBeLessThan(i("es-auth-flap-shut"));
    expect(desk).toContain('clipPath="url(#es-auth-env)"');
  });

  test("Reduce Motion rests every drawing on its finished frame", () => {
    const rm = css.slice(css.indexOf("Reduce Motion: each drawing rests"));
    for (const c of [".es-auth-print", ".es-auth-letter", ".es-auth-dig", ".es-auth-plane"]) expect(rm).toContain(c);
    expect(rm).toContain("offset-distance: 100%;");
  });
});
