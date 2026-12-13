/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

/**
 * The dock: what it is made of, and what it does when you drag it.
 */
describe("the dock", () => {
  const dock = readSource("components/home/HomeDock.tsx");
  const css = readSource("components/paper/paper.css");

  test("the selection is a mark behind the tab, and it slides rather than cuts", () => {
    // A low-contrast pill alone once carried the state (1.28:1). The mark
    // never carries it alone: the active tab also gets the full-strength
    // label colour and a heavier icon.
    expect(css).toContain(".es-dock-mark");
    expect(css).toContain('.es-dock-tab[data-active="yes"] {\n  color: var(--on-dock);');
    expect(css).toContain('.es-dock-tab[data-active="yes"] .es-dock-icon');
    // Tabs are equal width, so its place is index × width in CSS and it
    // moves with the tabs exactly while the dock resizes.
    expect(css).toContain("transform: translate(calc(var(--i, 0) * (var(--tab-w) + 2px)), -50%)");
    expect(dock).toContain('["--i" as string]: Math.max(0, activeIndex)');
    expect(css).toContain("transform 0.46s");
    // Silent on first placement; no transition while scrubbing.
    expect(css).toContain('.es-dock[data-motion="scrub"] .es-dock-mark');
    expect(dock).toContain('data-ready={ready ? "yes" : "no"}');
    expect(css).toContain("prefers-reduced-motion");
  });

  test("it floats: sized to its contents, clear paper either side, the plus never squeezed", () => {
    expect(css).toContain("max-width: calc(100% - 2 * var(--side))");
    expect(css).toMatch(/--full-w: clamp\(48px, calc\(\(100vw - 2 \* var\(--side\)/);
    // At 320px with Work on, the plus was once squeezed to 21px wide.
    const add = css.slice(css.indexOf(".es-dock .es-dock-add {"), css.indexOf("}", css.indexOf(".es-dock .es-dock-add {")));
    expect(add).toContain("flex: 0 0 auto");
    expect(add).toContain("width: var(--add)");
  });

  test("its size follows the finger, not a timer", () => {
    // One progress value, one-for-one with scroll distance, written to a
    // CSS variable — every size is computed from it.
    expect(dock).toContain("progress.current + dy / SCRUB_RANGE");
    expect(dock).toContain('nav.style.setProperty("--p"');
    expect(css).toContain("height: calc(76px - 16px * var(--p))");
    // A 64px plus at rest; tucked in, every target is still 48px.
    expect(css).toContain("--tab-h: calc(64px - 16px * var(--p))");
    expect(css).toContain("--add: calc(64px - 16px * var(--p))");
    // Held while the finger is down; settles on release in the last direction.
    expect(dock).toContain("if (touching) return;");
    expect(dock).toContain('apply(dir > 0 ? 1 : 0, "settle")');
    // Never thrown open by reaching the bottom: the iOS bounce is not
    // recorded as a position, and a change in the scroll range (the
    // browser toolbar at the bottom) is not read as you scrolling.
    expect(dock).not.toMatch(/max - 4/);
    expect(dock).toContain("if (y >= 0 && y <= max) seen.set(el, { y, max });");
    expect(dock).toContain("if (Math.abs(max - before.max) > 1) return;");
    // The router's jump to the top of a new page is not your scroll.
    expect(dock).toContain("quietUntil.current = performance.now() + ROUTE_QUIET_MS");
    // Pulling down at the top opens it, even on a page too short to scroll.
    expect(dock).toContain("PULL_OPEN");
    expect(dock).toContain("capture: true, passive: true");
  });

  test("one dock for the whole app, so it never reloads between screens", () => {
    // Mounted once in the root providers; screens only tell it what the
    // plus opens. Its size therefore carries across a change of page.
    const providers = readSource("app/providers.tsx");
    expect(providers).toContain("<DockProvider>{children}</DockProvider>");
    expect(dock).toContain("export function DockProvider");
    expect(dock).toContain("if (!ctx) return <DockBar");
    expect(dock).not.toMatch(/apply\(0, "settle"\);\n  \}, \[pathname/);
    // It sits outside every .es-home, so it carries the paper tokens itself.
    expect(dock).toContain('<div className="es-dock-host">');
    expect(css).toMatch(/\.es-home,\n\.es-dock-host \{\n  --paper/);
    expect(css).toMatch(/:root\.dark \.es-home,\n:root\.dark \.es-dock-host \{/);
    // And the shell no longer blanks to paper on a client-side page change.
    expect(readSource("components/layout/AppShell.tsx")).toContain("useSyncExternalStore(noSubscribe, () => true, () => false)");
  });

  test("a new spend lands as a tick on the plus", () => {
    expect(dock).toContain("LOGGED_EVENT");
    expect(dock).toContain('data-tick={tick ? "yes" : "no"}');
    expect(readSource("components/home/MorphExpenseForm.tsx")).toContain('seed?.origin === "ADD") window.dispatchEvent(new Event(LOGGED_EVENT))');
  });

  test("Work is a tab when it is on, and no tab when it is off", () => {
    expect(dock).toContain("settings.businessMode");
    expect(dock).toContain('const WORK: DockLink = { href: "/business", label: "Work", icon: "work" }');
    expect(dock).toContain('width: "auto"');
  });

  test("the plus is only a plus", () => {
    // It carried a dot for "logged today" — unexplained, and wired up on
    // one screen of three, so on Home and Month it was always filled.
    // Home's day dots already say it.
    expect(dock).not.toContain("loggedToday");
    expect(dock).not.toContain("inset 0 0 0 1.5px var(--dock)");
    // And it is a plus, not two words — which is what frees the room
    // for a fourth tab at all.
    expect(dock).not.toContain("Add spend<");
    expect(dock).toContain('aria-label="Log a spend"');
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
    const dark = css.slice(css.indexOf(":root.dark .es-dock {"), css.indexOf(".es-dock-tab {"));
    expect(dark).toContain("inset 0 1px 0");
    expect(dark).not.toContain("blur");
    // The reasons stay in the stylesheet: a flat dark bar over flat
    // cream invites both ideas again.
    const section = css.slice(css.indexOf("── the dock"), css.indexOf(".es-dock-tab {"));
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

  describe("icons that answer", () => {
    test("only the tab you chose moves, never on the page you land on", () => {
      expect(dock).toContain('data-chosen={active && chosen === l.href ? "yes" : "no"}');
      expect(dock).toContain("if (pathname === firstPath.current && chosen === null) return;");
    });

    test("every move sits behind Reduce Motion", () => {
      const block = css.slice(css.indexOf("Icons that answer"), css.indexOf("@keyframes es-ic-dip"));
      expect(block).toContain("@media (prefers-reduced-motion: no-preference)");
      for (const part of ["es-ic-rays", "es-ic-leaf", "es-ic-rings", "es-ic-handle", "es-ic-head"]) {
        expect(block).toContain(`[data-chosen="yes"] .${part}`);
        expect(dock).toContain(`className="${part}"`);
      }
    });
  });
});
