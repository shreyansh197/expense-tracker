/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

/**
 * Fixes from the brand-new-user audit: one day count and one rounding for the
 * daily figure everywhere, and the previews that must agree with Today.
 */
describe("one daily figure: days left including today, rounded down", () => {
  test("the statement import preview divides over the days Today counts", () => {
    const src = readSource("components/you/StatementImport.tsx");
    expect(src).toContain("ctx.forecast.spendDays, thisMonth");
    expect(src).not.toContain("ctx.forecast.remainingDays");
  });
  test("the month tip rounds down", () => {
    expect(readSource("lib/monthTips.ts")).toContain("Math.floor(i.spine.freePerDay)");
  });
  test("the morning digest and alerts round down", () => {
    const src = readSource("lib/notificationDigest.ts");
    expect(src.match(/Math\.floor\(p?\.?spine\.freePerDay\)/g)?.length).toBe(3);
  });
});

describe("editing a spend previews the change, not a second spend", () => {
  const form = readSource("components/home/MorphExpenseForm.tsx");
  test("the old amount goes back into what is free before the new one is taken", () => {
    expect(form).toContain("addMoney(ledger.free, wasHere)");
    expect(form).toContain("seed.month === ledger.month && seed.year === ledger.year");
  });
  test("a cheaper edit says up, not down", () => {
    expect(form).toContain("`up ${formatCurrency(Math.floor(after) - Math.floor(before))} from ");
  });
});

describe("what comes in each month is findable by its own words", () => {
  test("You, the screen and the number's working all say it the same way", () => {
    expect(readSource("components/you/YouScreen.tsx")).toContain('label="What comes in"');
    expect(readSource("components/you/YouNav.tsx")).toContain('label: "What comes in"');
    const budget = readSource("components/you/BudgetScreen.tsx");
    expect(budget).toContain('title="What comes in"');
    expect(budget).toContain("aria-label={FIRST_QUESTION.aria}");
    expect(budget).not.toContain("Default monthly budget");
  });
  test("Today's working has a 44px link to change it", () => {
    const calc = readSource("components/paper/NumberCalc.tsx");
    expect(calc).toContain("Change what comes in");
    expect(calc).toContain("minHeight: 44");
    expect(readSource("components/home/HomeScreen.tsx")).toContain('editHref="/settings/budget"');
  });
});

describe("notifications: the switch says what it does, iPhone is told to install first", () => {
  test("the You switch is the master switch and says so", () => {
    const you = readSource("components/you/YouScreen.tsx");
    expect(you).toContain('<Switch on={nudgeOn} label="Notifications"');
    expect(you).toContain("Evening nudge, bills due and more");
    expect(you).toContain('label="Which ones arrive"');
  });
  test("on iPhone and iPad the message asks for the Home Screen first", () => {
    const hook = readSource("components/you/useEveningNudge.ts");
    expect(hook).toContain('detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints) === "ios"');
    expect(hook).toContain("add ExpenStream to your Home Screen first and open it from there");
  });
});

describe("phone sign-in: the receipt keeps to the room that is left", () => {
  const desk = readSource("components/welcome/AuthDesk.tsx");
  const signin = readSource("components/welcome/SignInScreen.tsx");
  const css = readSource("components/paper/paper.css");
  const phone = css.slice(css.indexOf("The phone's sign-in keeps the printing receipt"), css.indexOf('@media (min-width: 1000px) and (orientation: landscape) {\n  .es-home.es-auth-split'));
  test("it stays above 'Show my number' on the sign-in page, not under the links", () => {
    expect(signin.indexOf('kind="budget"')).toBeLessThan(signin.indexOf("Show my number"));
    expect(signin).toContain("example={daily.income <= 0}");
  });
  test("it takes only the leftover height and scales to it", () => {
    expect(phone).toContain("flex: 1 1 0px;");
    expect(phone).toContain("min-height: 0;");
    expect(phone).toContain("overflow: hidden;");
    expect(phone).toContain("scale(var(--es-art-k");
    expect(desk).toContain("el.clientHeight / RECEIPT_H");
    expect(desk).toContain("ResizeObserver");
  });
  test("a slip of example figures says EXAMPLE, at 11px or more", () => {
    expect(desk).toContain("props.example");
    expect(desk).toMatch(/fontSize: 11, letterSpacing: "0\.14em"[^>]*>EXAMPLE</);
  });
  test("its edges show in dark mode: card colour and a hairline", () => {
    expect(phone).toContain("background: var(--card) !important;");
    expect(phone).toContain("inset 1px 0 0 var(--edge), inset -1px 0 0 var(--edge)");
    expect(phone).toContain("linear-gradient(135deg, var(--card) 33%");
  });
});

describe("Should I? knows when it is a first month", () => {
  test("the month context says so when no earlier month has anything logged", () => {
    expect(readSource("hooks/useMonthContext.ts")).toContain("firstMonth: !past.some((m) => m.count > 0)");
  });
});
