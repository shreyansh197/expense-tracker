/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";
import { readSource, expectBaselineContract, expectTouchTargets } from "./helpers/contractAssertions";

function readComponent(relativePath: string): string {
  const fullPath = path.resolve(__dirname, "..", relativePath);
  return fs.readFileSync(fullPath, "utf-8");
}

// =========== M4 inventory — baseline contract for every remaining component ===========
//
// Components without a dedicated `<name>.contract.test.ts` are locked here
// (docs/CONTRACT_TESTS.md §8). Each entry applies the shared baseline contract
// plus the accessible names / roles / states the component must keep.

interface InventoryEntry {
  path: string;
  mustContain?: string[];
  touchTargets?: boolean;
}

const INVENTORY: InventoryEntry[] = [
  { path: "components/pwa/AppReviewPrompt.tsx", mustContain: ['role="dialog"', 'aria-label="Dismiss review prompt"'] },
  { path: "components/pwa/RecoveryCodeBanner.tsx", mustContain: ['role="alert"', 'aria-label="Dismiss recovery code reminder"'] },
  { path: "components/ui/ErrorBoundary.tsx", mustContain: ["<Mishap", "<button"] },
];

describe("accessibility contracts — M4 component inventory", () => {
  test.each(INVENTORY.map((e) => [e.path, e] as const))("%s meets its contract", (_path, entry) => {
    const src = readSource(entry.path);
    expectBaselineContract(src);
    for (const needle of entry.mustContain ?? []) expect(src).toContain(needle);
    if (entry.touchTargets) expectTouchTargets(src);
  });

  test("the app honours prefers-reduced-motion; no JS animation library is left to bypass it", () => {
    // framer-motion is gone (nothing used it); every animation is CSS, and
    // both style sheets carry reduced-motion rules.
    expect(readSource("app/providers.tsx")).not.toContain("framer-motion");
    expect(readSource("app/globals.css")).toContain("@media (prefers-reduced-motion: reduce)");
    expect(readSource("components/paper/paper.css")).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
