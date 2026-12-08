/// <reference types="jest" />
/**
 * Phase F component contracts — source-level verification
 * Verifies accessibility attributes, CSS token usage, structural patterns,
 * and type safety for all Phase F components.
 */
import * as fs from "fs";
import * as path from "path";

function readComponent(relativePath: string): string {
  const fullPath = path.resolve(__dirname, "..", relativePath);
  return fs.readFileSync(fullPath, "utf-8");
}

// =========== Types contract ===========

describe("Types — Phase F additions", () => {
  const src = readComponent("types/index.ts").replace(/\s+/g, " ");

  test("DashboardSectionId includes 'achievements'", () => {
    expect(src).toContain('"achievements"');
  });

  test("DashboardSectionId includes 'insights'", () => {
    expect(src).toContain('"insights"');
  });

  test("Achievement interface exists with id and unlockedAt", () => {
    expect(src).toContain("interface Achievement");
    expect(src).toContain("unlockedAt: number");
  });

  test("UserSettings includes achievements field", () => {
    expect(src).toContain("achievements?: Achievement[]");
  });

  test("UserSettings includes accentColor field", () => {
    expect(src).toContain("accentColor?: string");
  });
});

// =========== Loading state contracts ===========

describe("loading state contracts", () => {
  test("Skeleton.tsx exports SkeletonSessionsList", () => {
    const src = readComponent("components/ui/Skeleton.tsx");
    expect(src).toContain("export function SkeletonSessionsList");
  });

  test("Skeleton.tsx exports SkeletonMembersList", () => {
    const src = readComponent("components/ui/Skeleton.tsx");
    expect(src).toContain("export function SkeletonMembersList");
  });
});
