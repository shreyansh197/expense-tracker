/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";

// ---- Helpers ----

function readComponent(relativePath: string): string {
  const fullPath = path.resolve(__dirname, "..", relativePath);
  return fs.readFileSync(fullPath, "utf-8");
}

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
