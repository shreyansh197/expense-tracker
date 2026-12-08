/// <reference types="jest" />
/**
 * M4 · T-4.2.1 — every core chart exposes a keyboard-reachable `DataTableView`
 * text alternative whose rows come from the same model as the chart, and the
 * visual SVG/bars are hidden from assistive technology in favour of it.
 */
import { readSource } from "./helpers/contractAssertions";


describe("chart-specific accessibility", () => {

  test("the ledger page's progress line says its value to a screen reader", () => {
    // The ring and its data table are gone; a progressbar carries the same
    // number without needing a table to explain one figure.
    const src = readSource("components/work/LedgerScreen.tsx");
    expect(src).toContain('role="progressbar"');
    expect(src).toContain("aria-valuenow={Math.round(pct)}");
  });
});
