/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Accessibility contract for TryCard (docs/CONTRACT_TESTS.md), and the
 * promise behind it: everything the app does is said once, up front, and
 * then offered on Today until it has been tried.
 */
describe("TryCard contract", () => {
  const src = readSource("components/home/TryCard.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the TryCard component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+TryCard\b/);
  });

  test("interactive elements keep their accessible names", () => {
    expect(src).toContain('aria-label="Things to try"');
    expect(src).toContain('aria-label="Hide things to try"');
  });
});

describe("telling people what the app does", () => {
  const firstRun = readSource("components/welcome/FirstRun.tsx");
  const home = readSource("components/home/HomeScreen.tsx");
  const shell = readSource("components/layout/AppShell.tsx");
  const you = readSource("components/you/YouScreen.tsx");

  test("a new person sees what they get before the first question", () => {
    expect(firstRun).toContain('useState<0 | 1 | 2 | 3>(start === "setup" ? 1 : 0)');
    expect(firstRun).toContain("<FeatureStory onScene={setScene} />");
    expect(shell).toContain('start={setupAsked ? "setup" : "intro"}');
  });

  test("Today offers what hasn't been tried, one slip at a time", () => {
    expect(home).toContain("!slip && <TryCard />");
  });

  test("each one ticks itself off where it is used", () => {
    expect(readSource("components/home/MorphExpenseForm.tsx")).toContain('markDiscovered("ask")');
    expect(readSource("hooks/useWishlist.ts")).toContain('markDiscovered("wish")');
    expect(readSource("components/you/StatementImport.tsx")).toContain('markDiscovered("import")');
    expect(readSource("components/month/HadChose.tsx")).toContain('markDiscovered("hadchose")');
    expect(readSource("components/close/MonthCard.tsx")).toContain('markDiscovered("card")');
    expect(readSource("components/year/YearScreen.tsx")).toContain('markDiscovered("year")');
  });

  test("You can bring the page back", () => {
    expect(you).toContain("window.dispatchEvent(new Event(TOUR_EVENT))");
    expect(shell).toContain('<FirstRun start="tour"');
  });
});

describe("FeatureStory contract", () => {
  const src = readSource("components/welcome/FeatureStory.tsx");
  const css = readSource("components/welcome/story.css");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
  });

  test("exports the FeatureStory component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+FeatureStory\b/);
  });

  test("a scene for every feature, each with its own line", () => {
    for (const k of ["number", "ask", "wish", "hadchose", "import", "card", "year"]) expect(src).toContain(`case "${k}":`);
    expect(src).toContain("{f.short}");
  });

  test("it can be stopped, stepped through and read without motion", () => {
    expect(src).toContain('aria-label={ended ? "Play again" : paused ? "Play" : "Pause"}');
    expect(src).toContain('aria-label="Previous"');
    expect(src).toContain('e.key === "ArrowRight"');
    expect(src).toContain('aria-live="polite"');
    expect(src).toContain("(prefers-reduced-motion: reduce)");
    expect(css).toContain("animation-play-state: paused !important;");
  });

  test("the heading is pencilled in afresh for every scene", () => {
    const firstRun = readSource("components/welcome/FirstRun.tsx");
    expect(firstRun).toContain("<PencilTitle text={FEATURES[scene].title} />");
    expect(firstRun).toContain("<FeatureStory onScene={setScene} />");
    expect(src).toContain("onScene?.(to);");
    expect(css).toContain("font-family: var(--font-pencil)");
    // written by sliding paper off it, not by repainting
    expect(css).toContain("to { transform: translateX(100%); }");
    const layout = readSource("app/layout.tsx");
    expect(layout).toContain('variable: "--font-pencil"');
    expect(layout).toContain("preload: false");
  });

  test("it moves only with transforms and opacity", () => {
    // every keyframe in the story animates transform or opacity, never layout
    const frames = (css.match(/@keyframes[^{]+\{(?:[^{}]*\{[^}]*\})*\s*\}/g) ?? []).join("\n");
    expect(frames).toContain("es-st-tear");
    expect(frames).not.toMatch(/\b(width|height|top|left|margin|padding):/);
  });
});
