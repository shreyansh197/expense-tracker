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
    expect(src).toContain("aria-label=\"Entry\"");
  });
});

describe("All entries on an iPad", () => {
  const insp = readSource("components/month/EntryInspector.tsx");
  const screen = readSource("components/month/MonthScreen.tsx");
  const list = readSource("components/month/MonthReceipt.tsx");

  test("a tap shows the entry beside the list instead of opening the form over it", () => {
    expect(screen).toContain("onPick={(e) => setInspect(e.id)}");
    expect(screen).toContain("selectedId={inspect}");
    expect(list).toContain('aria-current={selected ? "true" : undefined}');
  });

  test("the inspector offers what the phone's swipe and tap offer", () => {
    expect(insp).toContain("onClick={(ev) => onEdit(e, ev.currentTarget)}");
    expect(insp).toContain("onClick={() => onRepeat(e)}");
    expect(insp).toContain("onClick={() => onDelete(e)}");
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
