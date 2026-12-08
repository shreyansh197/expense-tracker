/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";

function readComponent(relativePath: string): string {
  const fullPath = path.resolve(__dirname, "..", relativePath);
  return fs.readFileSync(fullPath, "utf-8");
}

// =========== Loading states: skeleton components used for loading ===========

describe("loading states — skeleton components", () => {
  describe("Skeleton.tsx variants", () => {
    const src = readComponent("components/ui/Skeleton.tsx");

    test("exports base Skeleton component", () => {
      expect(src).toMatch(/export function Skeleton/);
    });

    test("exports SkeletonSessionsList", () => {
      expect(src).toMatch(/export function SkeletonSessionsList/);
    });

    test("exports SkeletonMembersList", () => {
      expect(src).toMatch(/export function SkeletonMembersList/);
    });

    test("skeleton has shimmer animation", () => {
      expect(src).toContain("shimmer");
    });

    test("SkeletonSessionsList has role=status and aria-busy", () => {
      const sessionsBlock = src.slice(src.indexOf("SkeletonSessionsList"));
      expect(sessionsBlock).toContain('role="status"');
      expect(sessionsBlock).toContain('aria-busy="true"');
    });

    test("SkeletonMembersList has role=status and aria-busy", () => {
      const membersBlock = src.slice(src.indexOf("SkeletonMembersList"));
      expect(membersBlock).toContain('role="status"');
      expect(membersBlock).toContain('aria-busy="true"');
    });
  });
});
