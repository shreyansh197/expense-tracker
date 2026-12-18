/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for WorkBoard (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("WorkBoard contract", () => {
  const src = readSource("components/work/WorkBoard.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the WorkBoard component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+WorkBoard\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain("aria-label=\"Ledger\"");
  });

  test("exposes its semantic roles", () => {
    expect(src).toContain("role=\"dialog\"");
  });

  test("exposes state to assistive technology", () => {
    expect(src).toContain("aria-expanded=");
    expect(src).toContain("aria-modal=");
  });
});

describe("Work on an iPad: the board", () => {
  const board = readSource("components/work/WorkBoard.tsx");
  const work = readSource("components/work/WorkScreen.tsx");
  const ledger = readSource("components/work/LedgerScreen.tsx");

  test("from the standing-dock width, Work is the board", () => {
    expect(work).toContain("const standing = useStandingDock();");
    expect(work).toContain("if (standing && !short) {");
    expect(work).toContain("<WorkBoard");
  });

  test("four columns: Open, Late, Paid in full, and the settled pile", () => {
    for (const label of ['label: "Open"', 'label: "Late"', 'label: "Paid in full"', '<span className="es-grp">Settled</span>']) {
      expect(board).toContain(label);
    }
    // No chart on the board — the user asked for it gone.
    expect(board).not.toMatch(/sum\.months|months\.map/);
  });

  test("each card's button moves it along, honestly", () => {
    // Unpaid: open the payment sheet (a payment covering it moves it).
    // Paid in full: settle it in place.
    expect(board).toContain('onMove={() => (c.key === "paid" ? onSettle(l) : setPanel({ id: l.id, pay: true }))}');
    expect(board).toContain("aria-label={paid ? `Settle ${ledger.name}` : `Log a payment for ${ledger.name}`}");
  });

  test("a card's name slides the ledger in from the right, over the board", () => {
    expect(board).toContain("onOpen={() => setPanel({ id: l.id, pay: false })}");
    expect(board).toContain("<LedgerScreen id={id} startPay={pay} onClose={shut} />");
    // Portalled: a fixed panel inside the page's sliding transform would be
    // pinned to the page, not the screen.
    expect(board).toContain("createPortal(");
    // Escape closes it, unless a sheet inside it is open.
    expect(board).toContain('e.key === "Escape" && !document.querySelector(".es-sheet-panel")');
  });

  test("the ledger closes instead of going back when it is a panel", () => {
    expect(ledger).toContain("onClose={onClose}");
    expect(ledger).toContain("if (onClose) onClose();");
    expect(readSource("components/you/SubScreen.tsx")).toContain('aria-label="Close"');
  });

  test("a payment opened straight from a card starts at what is left", () => {
    expect(ledger).toContain("key={open.kind === \"payment\" ? open.payment.id : `new-${totalReceived}`}");
  });
});
