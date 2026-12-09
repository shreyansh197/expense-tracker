/// <reference types="jest" />
import { readSource, stripComments, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * Home: the hero number, the day calendar, quick log, the toast, and the
 * month-end recap film that plays over it.
 */
describe("home — hero number (HeroOdometer)", () => {
  const src = readSource("components/home/HeroOdometer.tsx");
  const code = stripComments(src);

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("a screen reader hears the figure, the caption, then the action", () => {
    // An aria-label on the button would replace all of its content with the
    // action alone ("Show the daily amount"), so the app's main number would
    // never be read out.
    expect(code).not.toContain("aria-label={flipLabel}");
    expect(src).toContain('<span className="es-sr-only">');
    expect(src).toContain("${symbol}${text} ${caption}. ${flipLabel}");
  });

  test("the spoken figure is the real value, never the rolling reels", () => {
    // `shown` is all zeros before the roll; `text` is the actual amount.
    expect(code).not.toMatch(/es-sr-only">\s*\{`[^`]*\$\{shown\}/);
    // The reels and the visible caption are hidden so nothing reads twice.
    expect((code.match(/aria-hidden="true"/g) ?? []).length).toBeGreaterThanOrEqual(2);
  });
});

describe("home — month recap film", () => {
  const src = readSource("components/home/MonthRecapFilm.tsx");
  const css = readSource("components/paper/paper.css");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is a named modal dialog", () => {
    expect(src).toContain('role="dialog"');
    expect(src).toContain('aria-modal="true"');
    expect(src).toContain("aria-label={`${data.monthLabel} recap`}");
  });

  test("behaves like a modal: focus in, Escape out, focus back", () => {
    expect(src).toContain("dialog.current?.focus()");
    expect(src).toContain('e.key === "Escape"');
    expect(src).toContain('document.body.style.overflow = "hidden"');
    expect(src).toContain("back?.focus?.()");
    expect(src).toContain("tabIndex={-1}");
    // The focused container shows no ring; its buttons keep theirs.
    expect(css).toMatch(/\.es-recap:focus\s*\{\s*outline: none;/);
  });

  test("reduced motion skips straight to the final frame", () => {
    expect(src).toContain("prefers-reduced-motion: reduce");
  });
});

describe("home — day calendar (BubbleCalendar)", () => {
  const src = readSource("components/home/BubbleCalendar.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is a named region; each day is a toggle that reads its spend", () => {
    expect(src).toContain("aria-label={`${monthLabel} by day`}");
    expect(src).toContain("aria-pressed={isSelected}");
    expect(src).toContain("${formatCurrency(spent)} spent");
  });

  test("days that cannot be opened are disabled, not just dimmed", () => {
    expect(src).toContain("disabled={!tappable}");
  });
});

describe("home — quick log", () => {
  const src = readSource("components/home/QuickLogRow.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is a named region of real buttons", () => {
    expect(src).toContain('aria-label="Quick log"');
    expect(src).toMatch(/<button\s+type="button"/);
  });
});

describe("home — toast", () => {
  const src = readSource("components/home/HomeToast.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is announced politely, and Undo is a real button", () => {
    expect(src).toContain('role="status"');
    expect(src).toMatch(/<button\s+type="button"[\s\S]{0,200}onClick=\{onUndo\}[\s\S]{0,200}Undo/);
  });
});
