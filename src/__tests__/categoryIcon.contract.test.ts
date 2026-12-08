/// <reference types="jest" />
import { readSource, stripComments, expectBaselineContract, expectNoHardcodedHex } from "./helpers/contractAssertions";

/**
 * Contract for CategoryIcon and the shell introduced by the 2026.2 redesign
 * (docs/CONTRACT_TESTS.md; DESIGN_SYSTEM §4.5, §14).
 */
describe("CategoryIcon contract", () => {
  const src = readSource("components/ui/CategoryIcon.tsx");

  test("meets the baseline accessibility contract", () => {
    expectBaselineContract(src);
    expectNoHardcodedHex(src);
  });

  test("exports the CategoryIcon component", () => {
    expect(src).toMatch(/export\s+(default\s+)?function\s+CategoryIcon\b/);
  });

  test("is decorative: the row's own text names the category", () => {
    expect(src).toContain('aria-hidden="true"');
  });

  test("never paints the category colour as a solid fill", () => {
    const code = stripComments(src);
    expect(code).toContain("color-mix(in srgb, ${c} 16%, transparent)");
    expect(code).not.toMatch(/background(Color)?:\s*c\b/);
  });

  test("falls back to a tag icon and the fallback colour token", () => {
    expect(src).toContain("|| Tag");
    expect(src).toContain("var(--category-fallback)");
  });
});

describe("category colour is a tint, a dot or a chart mark (never a fill behind text)", () => {
  test("filter chips tint the selected category instead of filling it", () => {
    const chips = stripComments(readSource("components/expenses/CategoryChips.tsx"));
    expect(chips).not.toContain("backgroundColor: cat.color");
    expect(chips).toContain("color-mix(in srgb, ${cat.color} 16%, var(--surface))");
  });

  test("the category picker in the expense form follows the same rule", () => {
    const selector = stripComments(readSource("components/expenses/CategorySelector.tsx"));
    expect(selector).not.toContain("backgroundColor: cat.color");
  });

  test("expense rows draw the category through CategoryIcon", () => {
    expect(readSource("components/expenses/ExpenseList.tsx")).toContain("<CategoryIcon");
  });

  test("row actions stay reachable by assistive tech on phones, where the swipe tray is hidden from it", () => {
    const list = stripComments(readSource("components/expenses/ExpenseList.tsx"));
    expect(list).toContain("max-sm:sr-only max-sm:focus-within:not-sr-only");
    expect(list).not.toMatch(/hidden items-center opacity-0[^"]*sm:flex/);
    for (const name of ["Duplicate expense", "Edit expense", "Delete expense"]) {
      expect(list).toContain(`aria-label="${name}"`);
    }
  });
});

describe("PageHeader contract", () => {
  const src = readSource("components/layout/PageHeader.tsx");

  test("is the header landmark with the title before the actions", () => {
    expectBaselineContract(src);
    expect(src).toContain("<header");
    expect(src.indexOf("{children}")).toBeLessThan(src.indexOf("{actions}"));
  });

  // Home is the exception: it brings its own header, checked below, because
  // the date and the sync dot sit on paper rather than in the app chrome.
  test("every top-level screen uses it", () => {
    for (const file of ["app/expenses/page.tsx", "app/business/page.tsx", "components/analytics/AnalyticsHeader.tsx"]) {
      expect(readSource(file)).toContain("<PageHeader");
    }
  });

  test("Home supplies its own header landmark instead", () => {
    const home = readSource("components/home/HomeScreen.tsx");
    expect(home).toContain("<header");
    expect(home).toMatch(/aria-label="Choose month"/);
  });
});

describe("shell contracts from the redesign", () => {
  test("the month swipe lets go of gestures that are not its own", () => {
    const shell = readSource("components/layout/AppShell.tsx");
    // Strips of chips, a scrubbable month bar, rows you swipe to delete:
    // all of them read a sideways drag, and the shell used to take it
    // and change the month under the person instead.
    expect(shell).toContain("ownsSideways");
    expect(readSource("components/layout/monthSwipe.ts")).toContain(
      'closest("[data-no-month-swipe], .es-scroll")',
    );
    // The children cannot stop it themselves — this listens for touch
    // events and they handle pointer ones, which are separate streams.
    expect(readSource("components/paper/SwipeRow.tsx")).toContain("data-no-month-swipe");
    expect(readSource("components/month/MonthSpine.tsx")).toContain("data-no-month-swipe");
    // And the axis is settled from the movement, not from where the
    // finger started and where it left.
    expect(shell).toContain("onTouchMove");
    expect(shell).toContain("if (Math.abs(dy) >= Math.abs(dx)) s.mine = false;");
  });

  test("the add button is docked in the nav bar, not floating over content", () => {
    const nav = stripComments(readSource("components/layout/BottomNav.tsx"));
    expect(nav).not.toContain("fixed left-1/2");
    expect(nav).toContain('data-tour="fab"');
    expect(nav).toContain('aria-label="Main navigation"');
  });

  test("every tab keeps a visible label", () => {
    const nav = stripComments(readSource("components/layout/BottomNav.tsx"));
    expect(nav).not.toMatch(/\{isActive && \(\s*<span className="text-\[10px\]/);
    expect(nav).toContain("{label}");
  });

  test("the bar is always five slots so the add button stays centred in every mode", () => {
    const nav = stripComments(readSource("components/layout/BottomNav.tsx"));
    expect(nav).toContain("grid-cols-5");
    expect(nav).toContain("const LEADING_SLOTS = 2;");
    // Business mode: three destinations + More, never a sixth column.
    expect(nav).toContain("const businessLinks: NavItem[] = [HOME, EXPENSES, BUSINESS];");
    expect(nav).toContain("const businessOverflow: NavItem[] = [ANALYTICS, SETTINGS];");
    expect(nav).not.toMatch(/gridTemplateColumns/);
  });

  test("More is a named disclosure that Escape closes", () => {
    const nav = stripComments(readSource("components/layout/BottomNav.tsx"));
    expect(nav).toContain("aria-expanded={moreOpen}");
    expect(nav).toContain("aria-controls={moreOpen ? moreMenuId : undefined}");
    expect(nav).toContain('aria-label="More destinations"');
    expect(nav).toContain('e.key === "Escape" && moreOpen');
    expect(nav).toContain("closeMore(true)");
  });

  test("text on an accent fill uses the on-accent token", () => {
    const css = readSource("app/globals.css");
    expect(css).toMatch(/:root \{[\s\S]*--on-accent:/);
    expect(css).toMatch(/\.dark \{[\s\S]*--on-accent:/);
    expect(css).toMatch(/\.btn-primary \{[^}]*color: var\(--on-accent\)/);
  });
});
