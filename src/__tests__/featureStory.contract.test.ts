/// <reference types="jest" />
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * The opening story (docs/CONTRACT_TESTS.md): everything the app does is
 * shown once, to someone new, and can be watched again from You.
 */
describe("telling people what the app does", () => {
  const firstRun = readSource("components/welcome/FirstRun.tsx");
  const home = readSource("components/home/HomeScreen.tsx");
  const shell = readSource("components/layout/AppShell.tsx");
  const you = readSource("components/you/YouScreen.tsx");

  test("a new person watches the story before the first question", () => {
    expect(firstRun).toContain('useState<0 | 1>(start === "setup" ? 1 : 0)');
    expect(shell).toContain('start={setupAsked || storySeen ? "setup" : "intro"}');
  });

  test("a new person who answered on the sign-in screen gets it, once, with nothing asked", () => {
    expect(shell).toContain("if (n === 0) setStoryDue(true);");
    expect(shell).toContain("else markStorySeen();");
    expect(shell).toContain('<FirstRun start="story"');
  });

  test("no checklist nags about features afterwards", () => {
    expect(home).not.toContain("TryCard");
  });

  test("You can watch it again", () => {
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
