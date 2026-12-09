/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";

// ---- Helpers ----

function readComponent(relativePath: string): string {
  const fullPath = path.resolve(__dirname, "..", relativePath);
  return fs.readFileSync(fullPath, "utf-8");
}

// =========== BottomSheet contract ===========

describe("BottomSheet component contract", () => {
  const src = readComponent("components/ui/BottomSheet.tsx");

  test("exports DISMISS_THRESHOLD constant", () => {
    expect(src).toMatch(/const DISMISS_THRESHOLD\s*=\s*\d+/);
  });

  test("DISMISS_THRESHOLD is 100", () => {
    const match = src.match(/DISMISS_THRESHOLD\s*=\s*(\d+)/);
    expect(match).not.toBeNull();
    expect(parseInt(match![1], 10)).toBe(100);
  });

  test("uses spring.default for entrance animation", () => {
    expect(src).toContain("spring.default");
  });

  test("uses duration.exit for exit animation", () => {
    expect(src).toContain("duration.exit");
  });

  test("imports from motion/tokens", () => {
    expect(src).toMatch(/from\s+["']@\/lib\/motion\/tokens["']/);
  });

  test("uses the modal surface token (sheets sit one step above cards)", () => {
    expect(src).toContain("var(--surface-modal)");
  });

  test("uses var(--border) for border token", () => {
    expect(src).toContain("var(--border)");
  });

  test("uses role='dialog' for accessibility", () => {
    expect(src).toContain('role="dialog"');
  });

  test("uses aria-modal='true'", () => {
    expect(src).toContain('aria-modal="true"');
  });

  test("supports aria-label via label prop", () => {
    expect(src).toContain("aria-label={label}");
  });

  test("uses useFocusTrap for keyboard navigation", () => {
    expect(src).toContain("useFocusTrap");
  });

  test("handles visualViewport resize for mobile keyboard", () => {
    expect(src).toContain("visualViewport");
  });

  test("handles touch events for swipe-to-dismiss", () => {
    expect(src).toContain("onTouchStart");
    expect(src).toContain("onTouchMove");
    expect(src).toContain("onTouchEnd");
  });

  test("calculates opacity fade during drag", () => {
    // Opacity decreases as drag increases, clamped at 0.5
    expect(src).toMatch(/Math\.max\(1\s*-\s*dragY\s*\/\s*300,\s*0\.5\)/);
  });
});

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

  test("BottomSheet uses env(safe-area-inset-bottom)", () => {
    const src = readComponent("components/ui/BottomSheet.tsx");
    expect(src).toContain("safe-area-inset-bottom");
  });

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
