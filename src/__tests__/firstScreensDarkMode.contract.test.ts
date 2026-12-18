/// <reference types="jest" />
/**
 * Dark mode for the first-run and first-days screens: they use the paper's
 * semantic tokens (which turn over in `:root.dark`), never a hard-coded
 * light-only colour, and the token pairs they use clear WCAG contrast in
 * both themes. The numbers come from the CSS itself, not from a copy.
 */
import { readSource, stripComments } from "./helpers/contractAssertions";

const paper = readSource("components/paper/paper.css");
const folds = readSource("components/paper/folds.css");

/** The CSS that belongs to these screens (everything below these markers). */
const paperNew = paper.slice(paper.indexOf("/* ── The number in its ring"));
const foldsNew = folds.slice(folds.indexOf("/* ── First run, the two questions"));
const files: Record<string, string> = {
  "paper.css (number ring onward)": paperNew,
  "folds.css (first run)": foldsNew,
  "FirstRun.tsx": readSource("components/welcome/FirstRun.tsx"),
  "FinishSetupCard.tsx": readSource("components/home/FinishSetupCard.tsx"),
  "FirstDays.tsx": readSource("components/home/FirstDays.tsx"),
  "NumberDrops.tsx": readSource("components/home/NumberDrops.tsx"),
  "NumberRing.tsx": readSource("components/paper/NumberRing.tsx"),
  "NumberCalc.tsx": readSource("components/paper/NumberCalc.tsx"),
  "InstallPrompt.tsx": readSource("components/pwa/InstallPrompt.tsx"),
};

const LIGHT_ONLY = /#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\b(?:white|black)\b(?!-space)/;

describe("no hard-coded light-only colours on the first-run and first-days screens", () => {
  test.each(Object.keys(files))("%s", (name) => {
    const body = name.endsWith(".css") || name.includes("paper.css") ? files[name].replace(/\/\*[\s\S]*?\*\//g, "") : stripComments(files[name]);
    // a mask's #000 is an alpha channel, not a colour
    const hits = body
      .split("\n")
      .filter((l) => LIGHT_ONLY.test(l) && !/mask-image/.test(l) && !/^\s*(--[a-z0-9-]+):/.test(l));
    expect(hits).toEqual([]);
  });
  test("the ring's today-dot sits in a clear gap cut from the ring, as on the icon, on any surface", () => {
    const ring = readSource("components/paper/MonthRing.tsx");
    expect(ring).toContain("<mask id={cut}");
    expect(ring).toContain("r={RING.dotR + RING_GAP} fill=\"#000\"");
    expect(ring).not.toContain('stroke="var(--ring-bg, var(--paper))"');
    expect(paper).toMatch(/--ring-bg: var\(--paper\);/);
    expect(folds).toMatch(/--ring-bg: var\(--card\);/);
  });
});

function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\b/g)) out[m[1]] = m[2];
  return out;
}
const lum = (h: string) => {
  const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("contrast of the token pairs these screens use", () => {
  const light = tokens(paper.slice(paper.indexOf(".es-home,\n.es-dock-host {"), paper.indexOf("position: relative;")));
  const dark = { ...light, ...tokens(paper.slice(paper.indexOf(":root.dark .es-tokens,"), paper.indexOf("/* ── the dock")) ) };
  const themes = { light, dark };
  const text: [string, string][] = [
    ["ink", "paper"], ["ink", "card"], ["ink-2", "paper"], ["ink-2", "card"], ["ink-3", "paper"], ["ink-3", "card"],
    ["accent-text", "paper"], ["accent-text", "card"], ["accent-text", "raised"], ["over", "paper"], ["over", "card"],
    ["paper", "ink"], ["paper", "ok"],
  ];
  const ui: [string, string][] = [["edge", "paper"], ["edge", "card"], ["ink-4", "paper"], ["ink-4", "card"], ["ink", "paper"], ["accent-text", "paper"]];
  for (const [theme, t] of Object.entries(themes)) {
    test.each(text)(`${theme}: text %s on %s is at least 4.5:1`, (fg, bg) => {
      expect(t[fg]).toBeDefined();
      expect(t[bg]).toBeDefined();
      expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
    });
    test.each(ui)(`${theme}: UI %s on %s is at least 3:1`, (fg, bg) => {
      expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(3);
    });
  }
});
