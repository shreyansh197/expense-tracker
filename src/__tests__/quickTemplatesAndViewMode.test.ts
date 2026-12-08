/// <reference types="jest" />
/**
 * ═══════════════════════════════════════════════════════════════════
 * ExpenStream — Feature Tests: Quick Templates, Category View Mode,
 *               Today's Allowance Hero stat
 * ═══════════════════════════════════════════════════════════════════
 *
 * Requirements:
 *   Feature 2 — "Today's allowance" first-class in MonthSummaryHero
 *   Feature 3 — Quick expense templates on Expenses page
 *   Feature 4 — Category view toggle (Day | Category) on ExpenseList
 *
 * Environment: Node (Jest), source-level contract analysis
 */

import * as fs from "fs";
import * as path from "path";

const SRC = path.resolve(__dirname, "..");

function read(relativePath: string): string {
  return fs.readFileSync(path.resolve(SRC, relativePath), "utf-8");
}

// =========================================================================
// Feature 3: ExpenseTemplate type in types/index.ts
// =========================================================================

describe("ExpenseTemplate type definition (Feature 3)", () => {
  const src = read("types/index.ts");

  test("TC-F3-TYPE-01: ExpenseTemplate interface is exported", () => {
    expect(src).toMatch(/export\s+interface\s+ExpenseTemplate/);
  });

  test("TC-F3-TYPE-02: ExpenseTemplate has id, label, amount, category fields", () => {
    expect(src).toContain("id: string");
    expect(src).toContain("label: string");
    expect(src).toContain("amount: number");
    expect(src).toContain("category: CategoryId");
  });

  test("TC-F3-TYPE-03: ExpenseTemplate has optional remark field", () => {
    expect(src).toContain("remark?: string");
  });

  test("TC-F3-TYPE-04: UserSettings has optional quickTemplates field", () => {
    expect(src).toContain("quickTemplates?: ExpenseTemplate[]");
  });
});

// =========================================================================
// Dead code: SpendingHeatmap, ChronicleView, MonthStartAnchor removed
// =========================================================================

describe("Dead code files confirmed deleted", () => {
  const deleted = [
    "components/dashboard/SpendingHeatmap.tsx",
    "components/dashboard/ChronicleView.tsx",
    "components/dashboard/MonthStartAnchor.tsx",
  ];

  for (const file of deleted) {
    test(`${path.basename(file, ".tsx")} no longer exists`, () => {
      expect(fs.existsSync(path.resolve(SRC, file))).toBe(false);
    });
  }
});

// =========================================================================
// Dead code: No page imports the deleted components
// =========================================================================

describe("No active page imports deleted components", () => {
  const pages = [
    "app/page.tsx",
    "app/analytics/page.tsx",
  ];

  const deletedNames = ["SpendingHeatmap", "ChronicleView", "MonthStartAnchor"];

  for (const page of pages) {
    const src = read(page);
    for (const name of deletedNames) {
      test(`${page} does not import ${name}`, () => {
        expect(src).not.toContain(name);
      });
    }
  }
});
