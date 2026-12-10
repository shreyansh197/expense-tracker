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

  test("it opens on what is owed, then a slip per ledger, most urgent first", () => {
    const body = work.slice(work.indexOf("Owed to you"));
    expect(body.indexOf("late.map")).toBeGreaterThan(0);
    expect(body.indexOf("late.map")).toBeLessThan(body.indexOf("sum.ready.map"));
    expect(body.indexOf("sum.ready.map")).toBeLessThan(body.indexOf("open.map"));
  });

  test("each slip carries its state and its next step", () => {
    expect(work).toContain("function LedgerSlip");
    expect(work).toContain("DAYS LATE");
    expect(work).toContain("Mark it settled");
    expect(work).toContain("?pay=1");
    expect(readSource("components/work/LedgerScreen.tsx")).toContain('searchParams.get("pay") === "1"');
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
