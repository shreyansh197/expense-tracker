/// <reference types="jest" />
/**
 * ═══════════════════════════════════════════════════════════════════
 * ExpenStream — Dashboard Components Contract Tests
 * ═══════════════════════════════════════════════════════════════════
 *
 * Tests structural contracts of new dashboard components:
 *   - UpcomingStream (US-DASH-001)
 *   - MonthStartAnchor (US-DASH-002)
 *   - SpendingHeatmap pulse consolidation (US-DASH-004)
 *
 * Environment: Node (Jest), file-based AST/source analysis
 */

import * as fs from "fs";
import * as path from "path";

function readComponent(relativePath: string): string {
  const fullPath = path.resolve(__dirname, "..", relativePath);
  return fs.readFileSync(fullPath, "utf-8");
}

// =========================================================================
// TC-DASH-002: MonthStartAnchor — DELETED (dead code cleanup)
// Replaced by: deletion verification in cleanupVerification.test.ts
// =========================================================================

describe("MonthStartAnchor deleted (dead code cleanup)", () => {
  test("TC-DASH-002-DELETED: file no longer exists", () => {
    const fullPath = path.resolve(__dirname, "..", "components/dashboard/MonthStartAnchor.tsx");
    expect(fs.existsSync(fullPath)).toBe(false);
  });
});

// =========================================================================
// =========================================================================
// TC-DASH-004: SpendingHeatmap — DELETED (dead code cleanup)
// The pure pulse-rate calculation logic is preserved in TC-DASH-005.
// =========================================================================

describe("SpendingHeatmap deleted (dead code cleanup)", () => {
  test("TC-DASH-004-DELETED: file no longer exists", () => {
    const fullPath = path.resolve(__dirname, "..", "components/dashboard/SpendingHeatmap.tsx");
    expect(fs.existsSync(fullPath)).toBe(false);
  });
});

// =========================================================================
// TC-DASH-005: Pulse rate calculation unit tests
// Priority: HIGH | Pure logic extraction from SpendingHeatmap
// =========================================================================

describe("Pulse rate calculation", () => {
  function computePulseRate(todayTotal: number, avgDaily: number): { label: string; intensity: number } {
    if (avgDaily <= 0) return { label: "Calm", intensity: 0 };
    const ratio = todayTotal / avgDaily;
    if (ratio === 0) return { label: "Resting", intensity: 0 };
    if (ratio < 0.5) return { label: "Calm", intensity: 1 };
    if (ratio < 1) return { label: "Steady", intensity: 2 };
    if (ratio < 1.5) return { label: "Active", intensity: 3 };
    return { label: "Surging", intensity: 4 };
  }

  test("TC-DASH-005-01: avgDaily 0 → Calm (division guard)", () => {
    expect(computePulseRate(500, 0)).toEqual({ label: "Calm", intensity: 0 });
  });

  test("TC-DASH-005-02: todayTotal 0 → Resting", () => {
    expect(computePulseRate(0, 500)).toEqual({ label: "Resting", intensity: 0 });
  });

  test("TC-DASH-005-03: ratio 0.3 → Calm", () => {
    expect(computePulseRate(150, 500)).toEqual({ label: "Calm", intensity: 1 });
  });

  test("TC-DASH-005-04: ratio exactly 0.5 → Steady (boundary)", () => {
    expect(computePulseRate(250, 500)).toEqual({ label: "Steady", intensity: 2 });
  });

  test("TC-DASH-005-05: ratio 0.8 → Steady", () => {
    expect(computePulseRate(400, 500)).toEqual({ label: "Steady", intensity: 2 });
  });

  test("TC-DASH-005-06: ratio exactly 1.0 → Active (boundary)", () => {
    expect(computePulseRate(500, 500)).toEqual({ label: "Active", intensity: 3 });
  });

  test("TC-DASH-005-07: ratio 1.3 → Active", () => {
    expect(computePulseRate(650, 500)).toEqual({ label: "Active", intensity: 3 });
  });

  test("TC-DASH-005-08: ratio exactly 1.5 → Surging (boundary)", () => {
    expect(computePulseRate(750, 500)).toEqual({ label: "Surging", intensity: 4 });
  });

  test("TC-DASH-005-09: ratio 2.0 → Surging", () => {
    expect(computePulseRate(1000, 500)).toEqual({ label: "Surging", intensity: 4 });
  });

  test("TC-DASH-005-10: very small amounts still compute correctly", () => {
    expect(computePulseRate(1, 100)).toEqual({ label: "Calm", intensity: 1 });
  });

  test("TC-DASH-005-11: negative avgDaily treated as 0 (guard)", () => {
    expect(computePulseRate(100, -50)).toEqual({ label: "Calm", intensity: 0 });
  });

  test("TC-DASH-005-12: both 0 → Calm (division by zero guard)", () => {
    expect(computePulseRate(0, 0)).toEqual({ label: "Calm", intensity: 0 });
  });
});
