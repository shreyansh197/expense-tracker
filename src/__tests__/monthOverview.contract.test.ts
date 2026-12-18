/// <reference types="jest" />
import { readSource, stripComments, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * The Month overview: the budget bar, the forecast, where it went, what stood
 * out, the tips rail, recent months, and the loading state. Each piece is read
 * by a screen reader in the order it appears, so each has to name itself and
 * keep its figures in what gets read.
 */
describe("month overview — budget bar (MonthSpine)", () => {
  const src = readSource("components/month/MonthSpine.tsx");
  const code = stripComments(src);

  test("the daily figure is rounded down over the days counted today, like Today", () => {
    expect(src).toContain("Math.floor(spine.freePerDay)");
    expect(src).toContain("for the next {forecast.spendDays} days");
    expect(src).not.toContain("for the last");
  });

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("the bar is a named region and its day slices are decoration", () => {
    expect(src).toContain('aria-label="Budget"');
    expect(src).toContain('aria-hidden="true"');
  });

  test("the spent / committed / left figures are part of what gets read", () => {
    // An aria-label on the toggle would replace its text, so the three
    // figures — the reason the button exists — would never be announced.
    expect(code).not.toMatch(/aria-label=\{showPct/);
    expect(src).toContain('<span className="es-sr-only">{showPct ? ". Show amounts" : ". Show percentages"}</span>');
  });

  test("the empty part of the bar is named as headroom", () => {
    expect(src).toContain("% LEFT");
    expect(src).toContain("% OVER");
  });
});

describe("month overview — forecast line", () => {
  const src = readSource("components/month/MonthForecastLine.tsx");
  const code = stripComments(src);

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is a named region, and the range reads as a range", () => {
    expect(src).toContain('aria-label="Forecast"');
    expect(src).toContain("likely ");
  });

  test("the count-up hook runs before the early return", () => {
    // A month that ends while the screen is open flips remainingDays to 0;
    // a hook below the early return would change the hook order and throw.
    const component = code.slice(code.indexOf("export function MonthForecastLine"));
    expect(component.indexOf("useCountUp(")).toBeGreaterThan(-1);
    expect(component.indexOf("useCountUp(")).toBeLessThan(component.indexOf("return null"));
  });

  test("the count-up respects reduced motion and keeps a steady width", () => {
    expect(src).toContain("prefers-reduced-motion: reduce");
    expect(src).toContain('fontVariantNumeric: "tabular-nums"');
  });
});

describe("month overview — where it went (CategoryLedger)", () => {
  const src = readSource("components/month/CategoryLedger.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is a named region; categories disclose their rows", () => {
    expect(src).toContain('aria-label="Where it went"');
    expect(src).toContain("aria-expanded={isOpen}");
  });

  test("each row says what tapping it edits", () => {
    expect(src).toMatch(/aria-label=\{`Edit \$\{/);
  });

  test("orders rows without raw money arithmetic", () => {
    expect(stripComments(src)).not.toContain("b.amount - a.amount");
    expect(src).toContain("subMoney(b.amount, a.amount)");
  });
});

describe("month overview — stood out", () => {
  const src = readSource("components/month/StoodOut.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is a named region; each row names the entry and its amount", () => {
    expect(src).toContain('aria-label="Stood out"');
    expect(src).toContain("aria-label={`Edit ${e.remark || ledger.categoryName(e.category)}, ${formatCurrency(e.amount)}`}");
  });
});

describe("month overview — tips rail", () => {
  const src = readSource("components/month/MonthTips.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is a named region; the page dots are decoration", () => {
    expect(src).toContain('aria-label="Tips"');
    expect(src).toMatch(/justifyContent: "center", marginTop: 12 \}\} aria-hidden="true"/);
  });

  test("cards snap, so a swipe always lands on a whole tip", () => {
    expect(src).toContain('scrollSnapType: "x mandatory"');
  });
});

describe("month overview — recent months (MonthRidge)", () => {
  const src = readSource("components/month/MonthRidge.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("is a named region; each month reads its name, year and total", () => {
    expect(src).toContain('aria-label="Recent months"');
    expect(src).toContain("aria-label={`${r.label} ${r.year}, ${formatCurrency(r.total)}`}");
  });

  test("the month being viewed is marked as current", () => {
    expect(src).toContain('aria-current={r.current ? "true" : undefined}');
  });
});

describe("month overview — loading state (MonthSkeleton)", () => {
  const src = readSource("components/month/MonthSkeleton.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("announces loading from outside the hidden placeholder shapes", () => {
    const code = stripComments(src);
    expect(code).toContain('role="status"');
    expect(code).toContain("Loading this month");
    // Inside an aria-hidden wrapper the status would never be heard.
    expect(code.indexOf('role="status"')).toBeLessThan(code.indexOf('<div aria-hidden="true">'));
  });
});

describe("month overview — figures row at 320px", () => {
  const src = readSource("components/month/MonthSpine.tsx");
  test("the spent / committed / left row wraps instead of clipping", () => {
    expect(src).toContain('flexWrap: "wrap", columnGap: 18, rowGap: 6');
    expect(src).toContain("alignItems: \"flex-start\", minWidth: 0");
  });
});
