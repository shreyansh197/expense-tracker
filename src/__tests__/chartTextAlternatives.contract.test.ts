/// <reference types="jest" />
/**
 * M4 · T-4.2.1 — every chart-like figure says its value to assistive tech.
 * (The old DataTableView table alternative went with the charts it served;
 * the remaining figure is a progress line, so a progressbar role does it.)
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
