/// <reference types="jest" />
/**
 * Analytics page contracts (M4 · Sprint 4.2): information hierarchy, responsive
 * header, period state synchronisation, and the regressions reported against
 * Analytics (mobile header, ridge period, velocity overlap, hierarchy).
 */
import { readSource, expectBaselineContract, expectTouchTargets, expectSemanticClickTargets } from "./helpers/contractAssertions";

const page = readSource("app/analytics/page.tsx");

describe("AnalyticsPeriodSelector contract", () => {
  const src = readSource("components/analytics/AnalyticsPeriodSelector.tsx");

  test("is a labelled group of toggle buttons with 44px targets", () => {
    expectBaselineContract(src);
    expect(src).toContain('role="group"');
    expect(src).toContain('aria-label="History period"');
    expect(src).toContain("aria-pressed={active}");
    expect(src).toContain("aria-label={`Last ${n} months`}");
    expectTouchTargets(src);
  });

  test("segments can fill the row on mobile instead of squeezing neighbours", () => {
    expect(src).toContain("flex-1");
  });
});

describe("AnalyticsHeader contract (regression: squeezed 3M/6M/12M hid the month controls)", () => {
  const src = readSource("components/analytics/AnalyticsHeader.tsx");

  test("uses the shared page header and gives the period selector a row of its own", () => {
    expectBaselineContract(src);
    expect(src).toContain("<PageHeader");
    // The selector is a sibling AFTER the page header, never inside its actions.
    expect(src).toMatch(/<\/PageHeader>\s*<AnalyticsPeriodSelector/);
    expect(src).toContain('className="w-full md:max-w-xs"');
  });

  test("keeps the month switcher as the header's leading content and never shrinks it away", () => {
    expect(src).toMatch(/>\s*<MonthSwitcher \/>\s*<\/PageHeader>/);
    const header = readSource("components/layout/PageHeader.tsx");
    expect(header).toContain("<header");
    expect(header).toContain('<div className="min-w-0 flex-1">{children}</div>');
    expect(src).not.toMatch(/shrink-0 items-center gap-2">\s*\{\/\* Lookback/);
  });

  test("share is a named 44px button", () => {
    expect(src).toContain('aria-label="Share analytics summary"');
    expect(src).toContain("h-11 min-w-[44px]");
  });
});

describe("AnalyticsSection contract", () => {
  const src = readSource("components/analytics/AnalyticsSection.tsx");

  test("is a section labelled by its h2 and uses tokenised motion", () => {
    expectBaselineContract(src);
    expect(src).toContain("aria-labelledby={headingId}");
    expect(src).toContain("<h2 id={headingId}");
    expect(src).toContain("variants={fadeUp}");
  });
});

describe("ThisMonthOverview contract (hero is a number)", () => {
  const src = readSource("components/analytics/ThisMonthOverview.tsx");

  test("leads with the month's total and plain-language context", () => {
    expectBaselineContract(src);
    expect(src).toContain("aria-labelledby={headingId}");
    expect(src).toContain("text-hero-amount");
    expect(src).toContain('sentences.join(" ")');
  });

  test("keeps projection and anomalies upfront", () => {
    expect(src).toContain("<PredictiveBurnBar");
    expect(src).toContain("<AnomalyCallout");
  });
});

describe("PredictiveBurnBar / AnomalyCallout contracts", () => {
  test("projection is labelled as an estimate and summarised for screen readers", () => {
    const src = readSource("components/analytics/PredictiveBurnBar.tsx");
    expect(src).toContain("confidence estimate");
    expect(src).toContain('role="img"');
    expect(src).toMatch(/aria-label=\{`Spent \$\{formatCurrency\(actual\)\}/);
    expect(src).not.toMatch(/\$\{projectedColor\}\d{2}/);
  });

  test("anomalies are amber, listed, and carry a text reason (no decorative ping loop)", () => {
    const src = readSource("components/analytics/AnomalyCallout.tsx");
    expectBaselineContract(src);
    expect(src).toContain("<m.ul");
    expect(src).toContain("var(--warning-soft)");
    expect(src).not.toContain("animate-ping");
    expect(src).not.toMatch(/rgba\(/);
  });
});

describe("BiggestExpenses contract", () => {
  const src = readSource("components/analytics/BiggestExpenses.tsx");

  test("is a ranked ordered list", () => {
    expectBaselineContract(src);
    expect(src).toContain("<ol");
    expect(src).toContain('title="Biggest This Month"');
  });
});

describe("ComparisonView contract", () => {
  const src = readSource("components/analytics/ComparisonView.tsx");

  test("previous-month values are available to screen readers, not only as bars", () => {
    expectBaselineContract(src);
    expect(src).toContain('className="sr-only"');
    expect(src).toContain("${formatCurrency(row.prev)} in ${prevLabel}");
  });
});

describe("AnalyticsDeepDive contract (progressive disclosure)", () => {
  const src = readSource("components/analytics/AnalyticsDeepDive.tsx");

  test("is a real disclosure button inside a heading that exposes its state", () => {
    expectBaselineContract(src);
    expectSemanticClickTargets(src);
    expect(src).toMatch(/<h2 id=\{`\$\{panelId\}-heading`\}>\s*<button/);
    expect(src).toContain("aria-expanded={open}");
    expect(src).toContain("aria-controls={open ? panelId : undefined}");
    expect(src).toContain("min-h-[44px]");
  });

  test("collapsed by default and only loads its charts when opened", () => {
    expect(src).toContain("useState(false)");
    expect(src).toContain("{open && (");
    expect(src).toContain("<DeepDiveContent {...props} />");
    expect(src).toContain("variants={expandCollapse}");
  });

  test("keeps every secondary analysis available", () => {
    for (const name of ["<RollingAverageChart", "<CategoryVelocity", "<MerchantBreakdown", "<CategorySeasons"]) {
      expect(src).toContain(name);
    }
  });

  test("feeds day-level charts raw expenses for the full range, anchored on the selected month", () => {
    expect(src).toContain("periodAnchor(month, year, new Date())");
    expect(src).toContain("useExpenseRange(rangeMonths)");
  });
});

/*
  The Analytics route is now the Month screen. These contracts kept their
  intent — a page heading, an empty state, a lean route file, sections in
  order of usefulness — and were re-pointed at the components that carry
  them. The period selector and the merchant, seasons, rolling-average and
  category-velocity sections are gone, and the assertions about them with
  them: a 3/6/12-month selector on a page called Month confused the two
  ideas, and the four sections had no data worth the space.
*/
describe("Month page hierarchy and state", () => {
  const month = readSource("components/month/MonthScreen.tsx");

  test("the route file only mounts the screen", () => {
    expect(page).toContain("<MonthScreen");
    expect(page.split("\n").length).toBeLessThanOrEqual(40);
  });

  test("the visible month name is the page heading", () => {
    expect(month).toContain("<h1");
    expect(month).toContain("{ledger.label}");
  });

  test("renders the most actionable sections first, secondary analysis last", () => {
    const order = ["<MonthSpine", "<MonthForecastLine", "<CategoryLedger", "<StoodOut", "<MonthRidge"];
    const positions = order.map((needle) => month.indexOf(needle));
    expect(positions.every((pos) => pos > 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  test("offers both readings of the month: its shape and every entry", () => {
    expect(month).toContain("<MonthReceipt");
    expect(month).toMatch(/role="tablist"/);
  });

  // Regression: changing month re-runs the IndexedDB query, and the hook
  // behind it resets to an empty array while that is in flight. Reading
  // the empty state from that gap made the app assert "nothing logged in
  // December" about a month it had not read yet.
  test("waits for the month to be read before saying it is empty", () => {
    const loadingAt = month.indexOf("ledger.loading");
    const emptyAt = month.indexOf("ledger.expenses.length === 0");
    expect(loadingAt).toBeGreaterThan(-1);
    expect(emptyAt).toBeGreaterThan(-1);
    expect(loadingAt).toBeLessThan(emptyAt);
    expect(month).toContain("<MonthSkeleton");
  });

  test("Home's day receipt waits too", () => {
    const receipt = readSource("components/home/DayReceipt.tsx");
    const loadingAt = receipt.indexOf("loading ? (");
    const emptyAt = receipt.indexOf("shown.length === 0");
    expect(loadingAt).toBeGreaterThan(-1);
    expect(loadingAt).toBeLessThan(emptyAt);
    expect(readSource("components/home/HomeScreen.tsx")).toContain("loading={ledger.loading}");
  });

  test("shows one empty state rather than six empty sections", () => {
    expect(month).toContain("ledger.expenses.length === 0");
    expect(month).toContain("Nothing logged in");
  });

  // Brought over from the Expenses page, which had these and All entries
  // did not: deleting took three taps through the edit form, repeating was
  // impossible, "biggest this month" was unanswerable, and every row of
  // every day rendered on each keystroke.
  test("rows can be swiped for Repeat and Delete", () => {
    const receipt = readSource("components/month/MonthReceipt.tsx");
    expect(receipt).toContain("<SwipeRow");
    const swipe = readSource("components/paper/SwipeRow.tsx");
    // The gesture must lose ties to vertical, or it eats the page scroll.
    expect(swipe).toContain('Math.abs(mx) > Math.abs(my) ? "x" : "y"');
    expect(swipe).toContain("e.stopPropagation()");
    // Both actions reachable without a pointer.
    expect(swipe).toContain("onFocus");
  });

  test("a full swipe tears the strip off the receipt", () => {
    const swipe = readSource("components/paper/SwipeRow.tsx");
    expect(swipe).toContain("es-tear-run");
    // Paper is pushed toward you before it is pulled sideways, and it
    // rolls up at the end you are holding.
    expect(swipe).toContain("rotateY");
    expect(swipe).toContain("es-roll");
    // The scallops cut away the same paper they reveal, so the lift and
    // the desk showing through are what make the tear visible at all.
    expect(swipe).toContain("drop-shadow");
    expect(swipe).toContain("es-desk");
    // A delete that fails must not leave a row collapsed to nothing.
    expect(swipe).toContain("Promise.resolve(onDelete()).catch");
    const css = readSource("components/paper/paper.css");
    expect(css).toContain("mask-composite: intersect");
    expect(css).toContain(".es-roll");
    expect(css).toContain(".es-desk");
  });

  test("the tear opens at the rate the roll travels", () => {
    // Showing both torn edges down the whole row put a tear where there
    // was not one yet: ahead of the roll the perforation has not let go.
    const swipe = readSource("components/paper/SwipeRow.tsx");
    // Cropped by the desk, which is the torn length by definition.
    expect(swipe).toContain("es-desk-crop");
    expect(swipe).toContain("es-torn");
    // The desk slides out from under them; they stay where the row is.
    expect(swipe).toContain("${(-deskX).toFixed(2)}%");
    expect(swipe).toContain("es-torn-hold");
    // And the strip carries no perforation of its own any more.
    expect(swipe).not.toContain('"es-tear"');
  });

  test("the paper left behind is torn too", () => {
    // A perforation has two sides. The strip takes the concave half of
    // every scallop with it, so the rows above and below have to be left
    // holding the convex half, or the row reads as missing rather than
    // as torn out.
    const css = readSource("components/paper/paper.css");
    const torn = css.slice(css.indexOf(".es-torn {"), css.indexOf("@keyframes es-torn-hold"));
    expect(torn).toContain("circle at 6px 0, var(--card) 5px");
    expect(torn).toContain("circle at 6px 100%, var(--card) 5px");
    expect(css).toContain("--tear-arc");
    // Half a pitch out of step with the top, so the two edges do not
    // line up peak to peak. The offset has to be in the position: each
    // tile paints only its own 12px, so a circle centred on a tile's
    // edge comes out as half a bite.
    expect(torn).toContain("6px 0 / 12px 100%");
  });

  test("the tear runs to the edges of the receipt", () => {
    // A strip torn out of the middle of a slip, with untouched paper left
    // either side, does not read as torn off anything.
    const receipt = readSource("components/month/MonthReceipt.tsx");
    expect(receipt).toContain("bleed={16}");
    const swipe = readSource("components/paper/SwipeRow.tsx");
    expect(swipe).toContain("marginLeft: -bleed");
    expect(swipe).toContain("paddingLeft: bleed");
  });

  test("entries can be ordered by size, not only by date", () => {
    const receipt = readSource("components/month/MonthReceipt.tsx");
    expect(receipt).toContain('sort === "largest"');
    // Ranking by amount inside day groups would be meaningless, so that
    // order renders one flat list with the date on each row.
    expect(receipt).toContain("withDate");
  });

  test("the list pages rather than rendering the whole month", () => {
    const receipt = readSource("components/month/MonthReceipt.tsx");
    expect(receipt).toMatch(/const PAGE = \d+/);
    expect(receipt).toContain("ordered.slice(0, shown)");
    expect(receipt).toContain("setShown");
  });

  test("keeps the page lean: no inline canvas drawing or console logging", () => {
    for (const src of [page, month]) {
      expect(src).not.toContain("getContext(");
      expect(src).not.toMatch(/console\.(log|error)/);
    }
  });

  test("the removed sections are not reintroduced", () => {
    for (const name of ["MerchantRows", "CategorySeasons", "RollingAverage", "CategoryVelocity", "AnalyticsDeepDive", "WeekStubs"]) {
      expect(month).not.toContain(name);
      expect(page).not.toContain(name);
    }
  });
});

describe("useAnalyticsPeriod contract", () => {
  const src = readSource("hooks/useAnalyticsPeriod.ts");

  test("stores the period in the URL and validates it", () => {
    expect(src).toContain('searchParams.get("period")');
    expect(src).toContain('params.set("period", String(next))');
    expect(src).toContain("parseAnalyticsPeriod");
    expect(src).toContain("{ scroll: false }");
  });
});
