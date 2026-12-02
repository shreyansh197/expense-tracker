/// <reference types="jest" />
import * as fs from "fs";
import * as path from "path";

function readComponent(relativePath: string): string {
  const fullPath = path.resolve(__dirname, "..", relativePath);
  return fs.readFileSync(fullPath, "utf-8");
}

const COMPONENT_DIR = path.resolve(__dirname, "..", "components");

/** Recursively find all .tsx files */
function findTsxFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...findTsxFiles(full));
    else if (entry.name.endsWith(".tsx")) files.push(full);
  }
  return files;
}

// Intentional palette definition files — these define the palette and are allowed to have hex colors
const ALLOWED_HEX_FILES = new Set([
  "AccentColorPicker.tsx",
]);

// =========== No raw hex in component render output ===========

describe("color token consistency — no raw hex in non-palette components", () => {
  const allComponentFiles = findTsxFiles(COMPONENT_DIR);

  // Filter out intentional palette files
  const checkFiles = allComponentFiles.filter(f => {
    const name = path.basename(f);
    return !ALLOWED_HEX_FILES.has(name);
  });

  for (const file of checkFiles) {
    const relPath = path.relative(path.resolve(__dirname, ".."), file);
    const content = fs.readFileSync(file, "utf-8");

    // Skip if file has no hex colors at all
    const hexMatches = content.match(/#[0-9a-fA-F]{6}\b/g);
    if (!hexMatches) continue;

    test(`${relPath} — hex colors are only in CSS fallbacks (var(..., #xxx))`, () => {
      const lines = content.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineHexes = line.match(/#[0-9a-fA-F]{6}\b/g);
        if (!lineHexes) continue;

        for (const hex of lineHexes) {
          // Allowed patterns:
          // 1. CSS var fallback: var(--token, #hex)
          // 2. SVG fill for brand logos (Google)
          // 3. Comment lines
          // 4. Decorative colors (marked with comment)
          // 5. Array of swatches in settings (theme preview)
          // 6. Fallback arrays for SSR/canvas (FALLBACK_COLORS)
          // 7. QR code config objects (dark/light color)
          const isFallback = line.includes(`var(`) && line.includes(hex);
          const isSvgBrand = line.includes("fill=") && (line.includes("Google") || line.includes("path d="));
          const isComment = line.trim().startsWith("//") || line.trim().startsWith("*") || line.trim().startsWith("/*");
          const isDecorativeComment = line.includes("// decorative");
          const isSwatchArray = line.includes("swatches:");
          const isFallbackArray = line.includes("FALLBACK_COLORS") || (content.includes("FALLBACK_COLORS") && /^\s*"#[0-9a-fA-F]{6}"/.test(line.trim()));
          const isQrConfig = line.includes("dark:") || line.includes("light:");
          // Canvas and standalone print documents cannot resolve CSS var() colors.
          const isCanvasColor = /^\s*(?:ctx\.fillStyle\s*=|const color = meta\?\.color \?\?)/.test(line);
          const isCanvasFallback = line.includes("getComputedStyle(") && line.includes("getPropertyValue(");
          const printStylesStart = content.indexOf("<style>");
          const printStylesEnd = content.indexOf("</style>", printStylesStart);
          const lineOffset = lines.slice(0, i).join("\n").length;
          const isPrintStyle = path.basename(file) === "ExpenseExport.tsx" &&
            printStylesStart >= 0 && lineOffset > printStylesStart && lineOffset < printStylesEnd;

          const isAllowed = isFallback || isSvgBrand || isComment || isDecorativeComment || isSwatchArray || isFallbackArray || isQrConfig || isCanvasColor || isCanvasFallback || isPrintStyle;
          if (!isAllowed) {
            // Check if it's inside a CSS token definition (globals.css variable)
            const isTokenDef = line.match(/--[\w-]+\s*:\s*.*#/);
            expect({
              file: relPath,
              line: i + 1,
              hex,
              context: line.trim(),
              allowed: isAllowed || !!isTokenDef,
            }).toEqual(
              expect.objectContaining({ allowed: true })
            );
          }
        }
      }
    });
  }
});

// =========== SavingsGoalsWidget uses token references ===========

describe("color token consistency — SavingsGoalsWidget", () => {
  const src = readComponent("components/dashboard/SavingsGoalsWidget.tsx");

  test("uses accent token var(--accent) for progress and fund button", () => {
    expect(src).toContain("var(--accent)");
  });

  test("uses accent-soft token for soft backgrounds", () => {
    expect(src).toContain("var(--accent-soft)");
  });

  test("delegates funding and withdrawals to the shared funding sheet", () => {
    expect(src).toContain("<GoalFundingSheet");
    expect(src).toContain("applyGoalFunding");
  });

  test("does not have hardcoded #ef4444 or #dc2626", () => {
    expect(src).not.toContain("#ef4444");
    expect(src).not.toContain("#dc2626");
    expect(src).not.toContain("rgba(239,68,68");
  });
});

// =========== AuthModal uses CSS token references ===========

describe("color token consistency — AuthModal", () => {
  const src = readComponent("components/onboarding/AuthModal.tsx");

  test("mobile background uses the theme background token", () => {
    expect(src).toContain("var(--background)");
  });

  test("hero mesh uses primary and secondary tokens", () => {
    expect(src).toContain("color-mix(in srgb, var(--primary)");
    expect(src).toContain("color-mix(in srgb, var(--secondary)");
  });

  test("hero mesh uses the selected accent token", () => {
    expect(src).toContain("color-mix(in srgb, var(--accent)");
  });

  test("decorative orbs derive alpha from theme colors", () => {
    expect(src).toContain("radial-gradient(circle, color-mix(in srgb, var(--primary)");
    expect(src).toContain("radial-gradient(circle, color-mix(in srgb, var(--secondary)");
  });

  test("badge uses var(--auth-badge-bg) and var(--auth-badge-ring)", () => {
    expect(src).toContain("var(--auth-badge-bg)");
    expect(src).toContain("var(--auth-badge-ring)");
  });

  test("feature chips use color-mix for accent alpha derivations", () => {
    expect(src).toContain("color-mix(in srgb, var(--accent) 10%, transparent)");
    expect(src).toContain("color-mix(in srgb, var(--accent) 20%, transparent)");
  });

  test("does not have hardcoded hero hex values", () => {
    expect(src).not.toContain('"#0a0f1e');
    expect(src).not.toContain('"#0d1340');
    expect(src).not.toContain('"#130a2e');
    expect(src).not.toContain('"#22d3ee');
    expect(src).not.toContain('"#a78bfa');
  });

  test("no raw rgba with hardcoded brand RGB values", () => {
    expect(src).not.toContain("rgba(167,139,250");
    expect(src).not.toContain("rgba(34,211,238");
    expect(src).not.toContain("rgba(99,102,241");
  });
});

// =========== Chart tooltips use tokens without hex fallbacks ===========

describe("color token consistency — chart tooltip tokens", () => {
  const globals = fs.readFileSync(
    path.resolve(__dirname, "..", "app", "globals.css"),
    "utf-8"
  );

  test("globals.css defines chart tooltip tokens in :root", () => {
    expect(globals).toContain("--chart-tooltip-bg:");
    expect(globals).toContain("--chart-tooltip-fg:");
    expect(globals).toContain("--chart-tooltip-border:");
  });

  test("globals.css defines auth hero tokens in :root", () => {
    expect(globals).toContain("--auth-hero-bg:");
    expect(globals).toContain("--auth-hero-cyan:");
    expect(globals).toContain("--auth-hero-violet:");
  });

  test("globals.css defines auth orb tokens with dark overrides", () => {
    expect(globals).toContain("--auth-orb-1:");
    expect(globals).toContain("--auth-orb-2:");
    expect(globals).toContain("--auth-badge-bg:");
    expect(globals).toContain("--auth-badge-ring:");
  });
});

// =========== SecurityCard QR error handling ===========

describe("color token consistency — SecurityCard QR error state", () => {
  const src = readComponent("components/settings/SecurityCard.tsx");

  test("tracks QR error state", () => {
    expect(src).toContain("qrError");
  });

  test("shows informative message on QR failure instead of infinite spinner", () => {
    expect(src).toContain("QR code could not be generated");
    expect(src).toContain("manual entry");
  });

  test("QR error message does not leak internal details", () => {
    expect(src).not.toMatch(/stack\s*trace/i);
    expect(src).not.toContain("Error:");
  });
});
