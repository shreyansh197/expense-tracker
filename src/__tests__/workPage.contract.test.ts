/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

describe("the Work page", () => {
  const work = readSource("components/work/WorkScreen.tsx");
  const ledger = readSource("components/work/LedgerScreen.tsx");
  const forms = readSource("components/work/WorkForms.tsx");

  test("the routes show the new screens, under the dock", () => {
    expect(readSource("app/business/page.tsx")).toContain("<WorkScreen />");
    expect(readSource("app/business/[ledgerId]/page.tsx")).toContain("<LedgerScreen id={ledgerId} />");
    expect(work).toContain("<HomeDock");
  });

  test("it opens on what is owed, then what is late", () => {
    expect(work.indexOf("Owed to you")).toBeLessThan(work.indexOf('label="Late"'));
    expect(work.indexOf('label="Late"')).toBeLessThan(work.indexOf('label="Open"'));
  });

  test("the dashboard furniture is gone", () => {
    for (const gone of ["BusinessKpiCards", "TagBreakdown", "CollectionChart", "Search ledgers", "STATUS_FILTERS"]) {
      expect(work).not.toContain(gone);
    }
  });

  test("settled ledgers fold away", () => {
    expect(work).toContain("<Expand open={showSettled}>");
  });

  test("a payment opens holding what is left, dated today in local time", () => {
    expect(forms).toContain("left > 0 ? String(left)");
    expect(forms).toContain("isoDay()");
    expect(forms).not.toContain("toISOString");
  });

  test("deleting a ledger takes its payments with it", () => {
    const payments = ledger.indexOf("for (const p of payments) await deletePayment(p.id)");
    expect(payments).toBeGreaterThan(-1);
    expect(payments).toBeLessThan(ledger.indexOf("await deleteLedger(ledger.id)"));
  });

  test("paid in full is stamped", () => {
    expect(ledger).toContain("PAID IN FULL");
    expect(ledger).toContain("<Stamp");
  });

  test("the sidebar's New ledger still opens the sheet", () => {
    expect(work).toContain("useUIStore((s) => s.showLedgerForm)");
    expect(work).toContain("closeLedgerForm()");
  });

  test("with Work off, the page offers to turn it on rather than sending you away", () => {
    expect(work).toContain("updateSettings({ businessMode: true })");
  });
});
