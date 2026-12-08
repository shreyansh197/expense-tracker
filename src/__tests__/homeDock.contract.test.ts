/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

/**
 * The dock: what it is made of, and what it does when you drag it.
 */
describe("the dock", () => {
  const dock = readSource("components/home/HomeDock.tsx");
  const css = readSource("components/paper/paper.css");

  test("the selection is a rule, and it slides rather than cuts", () => {
    // The pill it replaces was #2E2A21 on a #16150F dock — 1.28:1, a
    // shape so close to its background that the text colour was
    // carrying the whole state on its own.
    expect(css).not.toContain(".es-dock-pill");
    expect(css).toContain(".es-dock-rule");
    expect(css).toContain("background: var(--on-dock)");
    // Measured, not worked out: the labels are words, so their widths
    // come from the font, and the font arrives after the markup.
    expect(dock).toContain("getBoundingClientRect");
    expect(dock).toContain("ResizeObserver");
    expect(css).toContain("transform 0.42s");
    // The first placement has to be silent, or every load starts with
    // the selection sliding in from the left edge.
    expect(css).toContain('.es-dock-rule[data-ready="no"]');
    expect(dock).toContain('data-ready={ready ? "yes" : "no"}');
    expect(css).toContain("prefers-reduced-motion");
  });

  test("the rule stops where the label does", () => {
    // Under the word, not around it — so it has to come in by the tab's
    // own side padding at each end.
    expect(dock).toContain("const TAB_PAD = 13");
    expect(dock).toContain("a.left - b.left + TAB_PAD");
    expect(dock).toContain("a.width - TAB_PAD * 2");
    // A selected tab that grows moves the one beside it, and the rule
    // ends up measuring a target that is still moving.
    expect(dock).toContain("padding: `0 ${TAB_PAD}px`");
  });

  test("Work is a tab when it is on, and no tab when it is off", () => {
    // Not a mode announced in a note. The old screen made it a switch
    // under Appearance and then had to print one.
    expect(dock).toContain("settings.businessMode");
    expect(dock).toContain('const WORK: DockLink = { href: "/business", label: "Work" }');
    // The dock is sized to what it holds, so a fourth tab fits.
    expect(dock).toContain('width: "auto"');
  });

  test("the plus says whether today has been written down", () => {
    // Solid once something has, a ring until then: the same grammar as
    // the day bubbles on Home.
    expect(dock).toContain("loggedToday");
    // Inside the button, drawn in the dock's own ink on the light face —
    // no cut-out ring, which is what turned it into a badge when it hung
    // outside on the dark bar.
    expect(dock).toContain("inset 0 0 0 1.5px var(--dock)");
    expect(dock).not.toContain("2px solid var(--dock)");
    expect(dock).toContain("top: 8");
    expect(dock).toContain("right: 8");
    // And it is a plus, not two words — which is what frees the room
    // for a fourth tab at all.
    expect(dock).not.toContain("Add spend<");
    expect(dock).toContain('aria-label="Add spend"');
  });

  test("the ghost that flies out of the plus is the plus", () => {
    // The seed's label is what the morph holds in place over the origin
    // until the panel has grown past it. While the button said the words,
    // the words were right; now it is a glyph, the old label flashed
    // "+  Add spend" across a button 46px wide.
    const morph = readSource("components/home/MorphExpenseForm.tsx");
    for (const src of ["components/home/HomeScreen.tsx", "components/month/MonthScreen.tsx", "components/home/useQuickAdd.ts"]) {
      expect(readSource(src)).not.toContain("Add spend\"");
      expect(readSource(src)).toContain('label: "+"');
    }
    // And the ghost draws the glyph rather than a text plus, which at
    // label size is visibly smaller than the button's own.
    expect(morph).toContain('seed?.origin === "ADD" ? (');
    expect(morph).toContain('d="M12 5v14M5 12h14"');
  });

  test("you can drag across it, and the shell keeps out of that", () => {
    // Pointer events and not touch ones, so the same handler covers a
    // finger, a mouse and a pen. Touch-only was the first version and
    // it did nothing at all under a cursor.
    expect(dock).toContain("onPointerDown");
    expect(dock).toContain("onPointerUp");
    expect(dock).not.toContain("onTouchStart");
    // Vertical scrolling still belongs to the page; sideways does not,
    // or the browser pans before the handler sees it.
    expect(dock).toContain('touchAction: "pan-y"');
    // The shell turns a sideways drag into a change of month otherwise.
    expect(dock).toContain("data-no-month-swipe");
    // A drag that ends over a link still fires a click on some browsers.
    expect(dock).toContain("onClickCapture");
    // And a drag off the end of the row is not a wrap-around.
    expect(dock).toContain("if (!next) return;");
  });

  test("the dock's surface carries nothing", () => {
    const at = css.indexOf(".es-dock {");
    const rule = css.slice(at, css.indexOf("}", at));
    // A frosted dock was tried and taken out: over flat cream a blur
    // samples cream and returns cream, and turned up far enough to see,
    // dark text came through it with the shape of words still in it.
    expect(css).not.toContain("backdrop-filter");
    // A soft shadow went the same way. This system lifts things with a
    // hard offset copy, the way one piece of paper shadows another —
    // never with a gaussian blur.
    expect(rule).not.toContain("box-shadow");
    expect(rule).toContain("background: var(--dock);");
    // One exception, and it is not a lift: #241f17 on a #14130f page is
    // 1.14:1, so in the dark the bar has no edge against what it floats
    // over unless it is given a hairline.
    const dark = css.slice(css.indexOf(":root.dark .es-dock {"), css.indexOf(".es-dock-rule"));
    expect(dark).toContain("inset 0 1px 0");
    expect(dark).not.toContain("blur");
    // The reasons stay in the stylesheet: a flat dark bar over flat
    // cream invites both ideas again.
    const section = css.slice(css.indexOf("── the dock"), css.indexOf(".es-dock-rule"));
    expect(section).toContain("frosted");
    expect(section).toContain("offset copy");
  });

  test("it stays the one dark thing on a light page, in both themes", () => {
    const dark = css.slice(css.indexOf(":root.dark .es-home"), css.indexOf("/* ── the dock"));
    expect(dark).toContain("--dock: #241f17");
    // And its foreground is NOT turned over with the theme: the dock is
    // a dark surface in both, so --paper on it would be nearly black in
    // one of them and the labels would vanish.
    expect(dark).not.toContain("--on-dock");
    expect(css).toContain("--on-dock: #eeeae1");
  });
});
