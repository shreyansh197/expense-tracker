/// <reference types="jest" />
import { readSource, stripComments, expectBaselineContract, expectNoHardcodedHex } from "./helpers/contractAssertions";

describe("screen headers", () => {

  test("Work, like Home, sets its own title on paper", () => {
    const work = readSource("components/work/WorkScreen.tsx");
    expect(work).toContain('<h1 className="es-display"');
    expect(work).toContain("Work");
  });

  test("Home supplies its own header landmark instead", () => {
    const home = readSource("components/home/HomeScreen.tsx");
    expect(home).toContain("<header");
    expect(home).toMatch(/aria-label="Choose month"/);
  });
});

describe("shell contracts from the redesign", () => {

  test("text on an accent fill uses the on-accent token", () => {
    const css = readSource("app/globals.css");
    expect(css).toMatch(/:root \{[\s\S]*--on-accent:/);
    expect(css).toMatch(/\.dark \{[\s\S]*--on-accent:/);
    expect(css).toMatch(/\.btn-primary \{[^}]*color: var\(--on-accent\)/);
  });
});
