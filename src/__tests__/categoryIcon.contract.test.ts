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
