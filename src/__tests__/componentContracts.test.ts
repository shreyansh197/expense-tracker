/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";

// ---- Helpers ----

function readComponent(relativePath: string): string {
  const fullPath = path.resolve(__dirname, "..", relativePath);
  return fs.readFileSync(fullPath, "utf-8");
}

// =========== Skeleton component contract ===========

describe("Skeleton component contract", () => {
  const src = readComponent("components/ui/Skeleton.tsx");

  test("uses var(--surface-secondary) for background", () => {
    expect(src).toContain("var(--surface-secondary)");
  });

  test("uses shimmer animation", () => {
    expect(src).toContain("shimmer");
  });

  test("shimmer animation is 1.8s ease-in-out infinite", () => {
    expect(src).toContain("shimmer 1.8s ease-in-out infinite");
  });

  test("uses var(--surface-hover) in gradient", () => {
    expect(src).toContain("var(--surface-hover)");
  });

  test("uses cn() for class merging", () => {
    expect(src).toContain("cn(");
  });

  test("accepts className prop", () => {
    expect(src).toContain("className?:");
  });

  test("exports named Skeleton function", () => {
    expect(src).toMatch(/export\s+function\s+Skeleton/);
  });

  test("does not use hardcoded color classes", () => {
    expect(src).not.toMatch(/bg-(gray|slate|zinc|neutral|stone)-\d/);
  });
});

// =========== Work loads onto blank paper ===========

describe("the Work routes load onto paper, not the old skeleton", () => {
  test.each(["app/business/loading.tsx", "app/business/[ledgerId]/loading.tsx"])("%s", (relPath) => {
    const src = readComponent(relPath);
    expect(src).toContain('className="es-home"');
    expect(src).toContain('aria-busy="true"');
    expect(src).not.toContain("@/components/ui/Skeleton");
  });
});

// =========== Month and You load onto paper too ===========

describe("Month and You load onto paper, not the old skeleton", () => {
  test.each(["app/analytics/loading.tsx", "app/settings/loading.tsx"])("%s", (relPath) => {
    const src = readComponent(relPath);
    expect(src).toContain("<PaperLoading");
    expect(src).not.toContain("@/components/ui/Skeleton");
  });
  test("PaperLoading is paper, busy, and shows nothing for the first half-second", () => {
    const src = readComponent("components/paper/PaperLoading.tsx");
    expect(src).toContain('className="es-home"');
    expect(src).toContain('aria-busy="true"');
    expect(src).toContain("es-fade-up .4s .5s");
  });
});

// =========== Skeleton sub-components ===========

describe("Skeleton sub-components", () => {
  const src = readComponent("components/ui/Skeleton.tsx");

  test("exports SkeletonKpiCards", () => {
    expect(src).toMatch(/export\s+function\s+SkeletonKpiCards/);
  });

  test("exports SkeletonChart", () => {
    expect(src).toMatch(/export\s+function\s+SkeletonChart/);
  });

  test("SkeletonKpiCards uses card-sm class token", () => {
    expect(src).toContain("card-sm");
  });

  test("SkeletonKpiCards has accessibility attributes", () => {
    expect(src).toContain('aria-label="Loading');
  });
});

// =========== Safe area completeness ===========

describe("safe area inset contracts", () => {


  test("Toast uses env(safe-area-inset-bottom)", () => {
    // Toasts are paper slips now; the inset lives with their position in CSS.
    expect(readComponent("components/ui/Toast.tsx")).toContain('className="es-toasts"');
    const css = readComponent("components/paper/paper.css");
    expect(css.slice(css.indexOf(".es-toasts {"), css.indexOf(".es-toast {"))).toContain("safe-area-inset-bottom");
  });

  test("OfflineScreen uses env(safe-area-inset-top)", () => {
    const src = readComponent("components/app/OfflineScreen.tsx");
    expect(src).toContain("safe-area-inset-top");
  });
});
