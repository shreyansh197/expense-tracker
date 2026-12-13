/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for EntryInspector (docs/CONTRACT_TESTS.md).
 * Scaffolded by scripts/gen-contract-test.js — extend with intent-level
 * assertions for this component's accessible name, role, and state.
 */
describe("EntryInspector contract", () => {
  const src = readSource("components/month/EntryInspector.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the EntryInspector component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+EntryInspector\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain("aria-label={`Entry: ${e.remark || ledger.categoryName(e.category)}`}");
    expect(src).toContain('aria-label="Close without saving"');
  });
});

describe("All entries on an iPad", () => {
  const insp = readSource("components/month/EntryInspector.tsx");
  const screen = readSource("components/month/MonthScreen.tsx");
  const list = readSource("components/month/MonthReceipt.tsx");

  test("a tap shows the entry beside the list instead of opening the form over it", () => {
    expect(screen).toContain("onPick={(e) => setInspect((cur) => (cur === e.id ? null : e.id))}");
    expect(screen).toContain("selectedId={inspect}");
    expect(list).toContain('aria-current={selected ? "true" : undefined}');
  });

  test("the entry is edited in place: amount, what, category, date, then Done", () => {
    for (const l of ["Amount", "What was it", "Category", "Date"]) expect(insp).toContain(l);
    expect(insp).toContain('role="radiogroup" aria-label="Category"');
    expect(insp).toContain("onSave({ category, amount: value");
    // Done always closes; it saves first only if something changed.
    expect(insp).toContain("disabled={!valid}");
    expect(insp).toContain("if (changed) onSave(");
    expect(insp).toContain("Delete entry");
  });

  test("only there while an entry is open, and it can always be put away", () => {
    expect(insp).toContain("if (!expense) return null;");
    expect(insp).toContain('aria-label="Close without saving"');
    expect(screen).toContain("onClose={closeInspector}");
  });

  test("it runs down the right edge, the full height", () => {
    const css = readSource("components/paper/paper.css");
    const block = css.slice(css.indexOf(".es-inspector {"));
    expect(block).toContain("position: fixed;");
    expect(block).toContain("right: 0;");
  });

  test("the phone keeps opening the form straight from the row", () => {
    expect(screen).toContain("onPick={handleEdit}");
  });
});

describe("a shut swipe tray lets taps through", () => {
  test("the whole row opens, not only its first 136px", () => {
    expect(readSource("components/paper/SwipeRow.tsx")).toContain('pointerEvents: dx === 0 ? "none" : "auto"');
  });
});
