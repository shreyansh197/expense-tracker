/// <reference types="jest" />
/**
 * iPad dead space, the setup card's length, the splash after sign-in, and
 * the ring's dot: the fixes from the December audit stay put.
 */
import { readSource } from "./helpers/contractAssertions";

const paper = readSource("components/paper/paper.css");

describe("columns that stay put actually stay put", () => {
  test("the page clips instead of becoming a scroll box (which would stop sticky)", () => {
    expect(paper).toContain("  overflow: hidden;\n  overflow: clip;\n  background: var(--paper);");
  });
  test("Today's number column stays in view while setting up on an iPad", () => {
    expect(paper).toMatch(/\.es-today\[data-setup\] \.es-today-main \{\s*position: sticky;\s*top: 0;/);
  });
  test("You's left column is held to the screen and scrolls inside itself", () => {
    expect(paper).toMatch(/\.es-you-side \{\s*max-height: calc\(100dvh - 52px\);\s*overflow-y: auto;/);
  });
});

describe("the setup card is short", () => {
  test("choice rows scroll sideways instead of wrapping", () => {
    expect(paper).toMatch(/\.es-setup-row \{\s*flex-wrap: nowrap;\s*overflow-x: auto;/);
  });
  test("the two links share a line", () => {
    expect(readSource("components/home/FinishSetupCard.tsx")).toContain('<div className="es-finish-links">');
  });
});

describe("the splash after sign-in", () => {
  const splash = readSource("components/app/LaunchSplash.tsx");
  test("only a fresh launch can be warm: a load in the same tab session plays in full", () => {
    expect(readSource("lib/launch.ts")).toContain('warm = quiet || (!sameSession && last > 0 && Date.now() - last < WARM_MS);');
    expect(splash).toContain("const warm = launchIsWarm();");
  });
  test("the offline cache's reload is quiet only if the splash already landed", () => {
    expect(readSource("components/pwa/ServiceWorkerRegistration.tsx")).toContain('if (splashHasLanded()) window.sessionStorage.setItem("es:quiet-reload", "1");');
  });
});

describe("Today, first days", () => {
  const home = readSource("components/home/HomeScreen.tsx");
  test("no example receipt before anything is logged", () => {
    expect(home).not.toContain("<FirstReceipt");
  });
  test("with the setup card open and no category, the quick log's button gives way to the card's", () => {
    expect(home).toContain("{!(setupOpen && quickLogEmpty) && <QuickLogRow");
    expect(readSource("components/you/RuleForm.tsx")).toContain("{onAddCategory && newCat === null && (");
  });
  test("the Tap the number hint is shown only on a cold launch", () => {
    expect(home).toContain("{mounted && showFlipHint && (");
    expect(home).toContain("takeLaunchHint()");
  });
});

describe("Work matches the other screens", () => {
  const work = readSource("components/work/WorkScreen.tsx");
  const ledger = readSource("components/work/LedgerScreen.tsx");
  test("Work opens on its figure as the page's header, on the paper, as You does", () => {
    const you = readSource("components/you/YouScreen.tsx");
    const head = 'className="es-display" style={{ margin: "4px 0 0", fontSize: 56, lineHeight: 1, letterSpacing: "-1.6px" }}';
    expect(you).toContain(head);
    expect(work).toContain(head);
    expect(work.indexOf("on the paper as its header")).toBeGreaterThan(-1);
    expect(work.indexOf("on the paper as its header")).toBeLessThan(work.indexOf("Came in, last six months"));
    expect(ledger).toContain('fontSize: 54, lineHeight: 1.02, letterSpacing: "-1.4px"');
  });
  test("no page wipes out the grain with an inline background shorthand", () => {
    for (const f of ["components/work/WorkScreen.tsx", "components/you/YouScreen.tsx", "components/you/SubScreen.tsx", "app/privacy/page.tsx", "app/terms/page.tsx", "app/business/loading.tsx"]) {
      expect(readSource(f)).not.toMatch(/es-home[^>]*\bbackground: "var\(--paper\)"/);
    }
  });
  test("a ledger has one Log a payment button, not a second row under the payments", () => {
    expect(ledger.match(/>\s*Log a payment\s*</g)?.length ?? 0).toBeLessThanOrEqual(2); // iPad board view + phone view, one each
    expect(ledger).not.toContain('<span style={{ flex: 1, fontSize: 14.5, fontWeight: 600 }}>Log a payment</span>');
  });
});

describe("You on a 13-inch iPad held sideways", () => {
  const you = readSource("components/you/YouScreen.tsx");
  test("the settings run two-up there, The app starts the second column, Account ends the first", () => {
    expect(paper).toMatch(/@media \(min-width: 1300px\) and \(orientation: landscape\) \{\s*\.es-you-list > \.es-you-break \{\s*break-before: column;/);
    expect(you).toContain('{(tier === "tablet" || tier === "wide") && account}');
  });
  test("the card ends with the columns, not at the foot of the screen", () => {
    expect(paper).toMatch(/@media \(min-width: 1300px\) and \(orientation: landscape\) \{[^}]*\.es-you-side \{\s*min-height: 0;/);
  });
});

describe("every size lines up", () => {
  test("a 13-inch held upright uses its width", () => {
    expect(paper).toMatch(/@media \(min-width: 960px\) and \(orientation: portrait\) \{\s*:root \{\s*--es-col: min\(calc\(100vw - 120px\), 880px\);/);
  });
  test("Account goes under the card only where the screen is tall enough", () => {
    expect(paper).toMatch(/@media \(min-width: 1000px\) and \(orientation: landscape\) and \(min-height: 800px\) \{\s*\.es-you-acct-side \{\s*display: block;/);
  });
  test("Month's tabs and both arrows wrap together", () => {
    expect(readSource("components/month/MonthScreen.tsx")).toContain("The tabs and both arrows move as one");
  });
});

describe("phone held sideways and the iPad ring", () => {
  test("the dock comes down to a phone's scale on a short landscape screen", () => {
    expect(paper).toMatch(/@media \(min-width: 700px\) and \(max-height: 520px\) and \(orientation: landscape\) \{[\s\S]*?--tab-h: 48px;/);
  });
  test("Today's ring grows with an upright iPad", () => {
    expect(paper).toContain(".es-phone-only > .es-month-badge > svg {\n    width: clamp(56px, 8vw, 88px);");
  });
});
