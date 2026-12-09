/// <reference types="jest" />
/**
 * ═══════════════════════════════════════════════════════════════════
 * ExpenStream — Deleted Component Cleanup Verification
 * ═══════════════════════════════════════════════════════════════════
 *
 * Requirements Traceability:
 *   US-CLEANUP-001  Remove dead dashboard components (Task 1)
 *   US-CLEANUP-002  No orphan imports remain after deletion
 *   US-CLEANUP-003  Dashboard page uses new components only
 *
 * Verifies that the 11 deleted files are actually gone and
 * that no remaining files import from them.
 *
 * Environment: Node (Jest), filesystem checks
 */

import * as fs from "fs";
import * as path from "path";

const SRC = path.resolve(__dirname, "..");

function fileExists(relativePath: string): boolean {
  return fs.existsSync(path.resolve(SRC, relativePath));
}

// =========================================================================
// TC-CLEAN-001: Deleted component files no longer exist
// Priority: HIGH | US-CLEANUP-001
// =========================================================================

describe("Deleted component files are removed", () => {
  const deletedFiles = [
    "components/dashboard/KpiCards.tsx",
    "components/dashboard/AlertsPanel.tsx",
    "components/dashboard/DailyTrendChart.tsx",
    "components/dashboard/SmartInsights.tsx",
    "components/dashboard/SpendingInsights.tsx",
    "components/dashboard/SpendingComparison.tsx",
    "components/dashboard/AchievementsCard.tsx",
    "components/dashboard/SubscriptionsSummary.tsx",
    "components/dashboard/SpendingPulse.tsx",
    // Pre-launch cleanup (Dec 2026): goals, Money DNA, challenges and the
    // achievements hook were unreachable from every page, route and layout.
    "components/settings/GoalsManager.tsx",
    "components/dashboard/SavingsGoalsWidget.tsx",
    "components/goals/GoalFundingSheet.tsx",
    "components/dashboard/MoneyDnaCard.tsx",
    "components/dashboard/FingerprintBlob.tsx",
    "components/dashboard/SpendingChallenges.tsx",
    "components/ui/DataTableView.tsx",
    "lib/goals.ts",
    "lib/moneyDna.ts",
    "lib/fingerprint.ts",
    "lib/challenges.ts",
    "lib/chronicle.ts",
    "hooks/useAchievements.ts",
  ];

  for (const file of deletedFiles) {
    const name = path.basename(file, ".tsx");
    test(`TC-CLEAN-001-${name}: ${file} does not exist`, () => {
      expect(fileExists(file)).toBe(false);
    });
  }
});

// =========================================================================
// TC-CLEAN-002: Deleted library files no longer exist
// Priority: HIGH | US-CLEANUP-001
// =========================================================================

describe("Deleted library files are removed", () => {
  test("TC-CLEAN-002-01: offlineQueue.ts deleted", () => {
    expect(fileExists("lib/offlineQueue.ts")).toBe(false);
  });
});

// =========================================================================
// TC-CLEAN-003: Deleted test files no longer exist
// Priority: MEDIUM | US-CLEANUP-001
// =========================================================================

describe("Deleted test files are removed", () => {
  const deletedTests = [
    "__tests__/spendingInsights.test.ts",
    "__tests__/offlineQueue.test.ts",
  ];

  for (const file of deletedTests) {
    const name = path.basename(file, ".test.ts");
    test(`TC-CLEAN-003-${name}: ${file} does not exist`, () => {
      expect(fileExists(file)).toBe(false);
    });
  }
});

// =========================================================================
// TC-CLEAN-004: No orphan imports in dashboard page
// Priority: HIGH | US-CLEANUP-002
// =========================================================================

describe("Dashboard page has no orphan imports", () => {
  const dashboardSrc = fs.readFileSync(
    path.resolve(SRC, "app", "page.tsx"),
    "utf-8",
  );

  const removedComponents = [
    "KpiCards",
    "AlertsPanel",
    "DailyTrendChart",
    "SmartInsights",
    "SpendingInsights",
    "SpendingComparison",
    "AchievementsCard",
    "SubscriptionsSummary",
    "SpendingPulse",
  ];

  for (const comp of removedComponents) {
    test(`TC-CLEAN-004-${comp}: no import of ${comp}`, () => {
      expect(dashboardSrc).not.toContain(`import { ${comp}`);
      expect(dashboardSrc).not.toContain(`import ${comp}`);
      expect(dashboardSrc).not.toContain(`from "./${comp}"`);
      expect(dashboardSrc).not.toContain(`from "../${comp}"`);
    });

    test(`TC-CLEAN-004-${comp}-use: no JSX usage of <${comp}`, () => {
      expect(dashboardSrc).not.toContain(`<${comp}`);
    });
  }
});

// =========================================================================
// TC-CLEAN-005: New dashboard components are present
// Priority: HIGH | US-CLEANUP-003
// =========================================================================

describe("Dashboard page uses new components", () => {
  const dashboardSrc = fs.readFileSync(
    path.resolve(SRC, "app", "page.tsx"),
    "utf-8",
  );
  // Home is now the HomeScreen component; page.tsx is only the route that
  // mounts it, so the assertions about what Home shows read this file.
  const homeSrc = fs.readFileSync(
    path.resolve(SRC, "components", "home", "HomeScreen.tsx"),
    "utf-8",
  );
  const calendarSrc = fs.readFileSync(
    path.resolve(SRC, "components", "home", "BubbleCalendar.tsx"),
    "utf-8",
  );
  const receiptSrc = fs.readFileSync(
    path.resolve(SRC, "components", "home", "DayReceipt.tsx"),
    "utf-8",
  );

  // Recurring expenses still to come used to be a list (UpcomingStream).
  // Home now draws them on the calendar as dashed rings and lists them in
  // the receipt when you tap the day — same information, fewer words.
  test("TC-CLEAN-005-01: shows recurring expenses that are still to come", () => {
    expect(calendarSrc).toContain("plannedTotalFor");
    expect(receiptSrc).toContain("plannedByDay");
    expect(receiptSrc).toContain("COMING UP");
  });

  // TC-CLEAN-005-02: MonthStartAnchor was removed from page.tsx (dead code cleanup)
  test("TC-CLEAN-005-02: does NOT import MonthStartAnchor (dead code removed)", () => {
    expect(dashboardSrc).not.toContain("MonthStartAnchor");
  });

  // TC-CLEAN-005-03: goals, challenges, Money DNA, postcard and achievements were removed
  test("TC-CLEAN-005-03: does NOT use the removed extras", () => {
    for (const name of ["PostcardPrompt", "MonthlyPostcard", "SavingsGoalsWidget", "SpendingChallenges", "MoneyDnaCard", "useAchievements"]) {
      expect(dashboardSrc).not.toContain(name);
    }
  });

  // Home is where people land, so the hooks with side effects have to run
  // here or they never run at all.
  test("TC-CLEAN-005-05: keeps notifications and recurring auto-logging running", () => {
    expect(homeSrc).toContain("useNotifications");
    expect(homeSrc).toContain("useRecurringExpenses");
  });

  test("TC-CLEAN-005-06: shows what was spent today", () => {
    expect(homeSrc).toContain("<DayReceipt");
    expect(receiptSrc).toContain("TODAY");
    expect(receiptSrc).toContain("totalFor");
  });

  // The old hero showed the average spent per day so far. Home shows what is
  // left to spend per remaining day instead — the figure you can act on.
  test("TC-CLEAN-005-07: leads with what is left to spend per day", () => {
    expect(homeSrc).toContain("<HeroOdometer");
    expect(homeSrc).toContain("ledger.perDay");
  });
});

// =========================================================================
// TC-CLEAN-006: New component files exist
// Priority: HIGH | Verifies all new files were created
// =========================================================================

describe("New component files exist", () => {
  const newFiles = [
    "hooks/useNotifications.ts",
    "lib/pushSubscription.ts",
    "app/api/push/subscribe/route.ts",
    "app/api/push/send/route.ts",
    "app/api/push/vapid-key/route.ts",
  ];

  for (const file of newFiles) {
    const name = path.basename(file).replace(/\.[^.]+$/, "");
    test(`TC-CLEAN-006-${name}: ${file} exists`, () => {
      expect(fileExists(file)).toBe(true);
    });
  }
});

// =========================================================================
// TC-CLEAN-007: Dead code files confirmed deleted (Phase-G cleanup)
// Priority: HIGH | SpendingHeatmap, ChronicleView, MonthStartAnchor
// =========================================================================

describe("Phase-G dead code files are deleted", () => {
  const deletedFiles = [
    "components/dashboard/SpendingHeatmap.tsx",
    "components/dashboard/ChronicleView.tsx",
    "components/dashboard/MonthStartAnchor.tsx",
  ];

  for (const file of deletedFiles) {
    const name = path.basename(file, ".tsx");
    test(`TC-CLEAN-007-${name}: ${file} does not exist`, () => {
      expect(fileExists(file)).toBe(false);
    });
  }
});
