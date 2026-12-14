/// <reference types="jest" />
/**
 * The shell, the front door, the lock screen and the slips on Home — all
 * paper now, with the old sidebar, bottom bar, tutorial and auth modal gone.
 */
import * as fs from "fs";
import * as path from "path";
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

const exists = (rel: string) => fs.existsSync(path.resolve(__dirname, "..", rel));

describe("app shell", () => {
  const shell = readSource("components/layout/AppShell.tsx");

  test("baseline contract", () => expectBaselineContract(shell));

  test("draws no navigation of its own: every screen brings its dock", () => {
    for (const old of ["Sidebar", "BottomNav", "RouteTransition", "ExpenseFormModal", "WelcomeTutorial", "AuthModal", "<PinLock"]) {
      expect(shell).not.toContain(old);
    }
  });

  test("signed out → the paper sign-in; first run → three questions; locked → the paper keypad", () => {
    expect(shell).toContain("if (!isAuthenticated) return <SignInScreen />;");
    expect(shell).toContain("<FirstRun");
    expect(shell).toContain("<PinUnlock");
  });

  test("a returning user with a budget is never asked for one again", () => {
    expect(shell).toContain('"expenstream-tutorial-seen"');
    expect(shell).toContain("(!setupSeen && !(settings.salary > 0))");
  });

  test("first run state is worked out during render, not copied into state by an effect", () => {
    expect(shell).toContain("const needsSetup =");
    expect(shell).not.toContain("setNeedsSetup");
    expect(shell).not.toContain("setHydrated");
  });

  test("the old screens are gone and their addresses redirect", () => {
    for (const gone of ["app/expenses/page.tsx", "app/category/[slug]/page.tsx", "app/settings/advanced/page.tsx", "app/landing/page.tsx", "app/login/page.tsx"]) {
      expect(exists(gone)).toBe(false);
    }
    const config = fs.readFileSync(path.resolve(__dirname, "../../next.config.ts"), "utf8");
    for (const src of ["/expenses", "/category/:slug", "/settings/advanced", "/landing", "/login"]) {
      expect(config).toContain(`source: "${src}"`);
    }
  });
});

describe("sign-in screen", () => {
  const src = readSource("components/welcome/SignInScreen.tsx");

  test("baseline contract", () => expectBaselineContract(src));

  test("Google is first; email is one tap away", () => {
    expect(src.indexOf("Continue with Google")).toBeLessThan(src.indexOf("Continue with email"));
    expect(src).toContain('window.location.href = "/api/auth/google"');
  });

  test("keeps every way in the old modal had: register, sign in, two-step, reset", () => {
    expect(src).toContain("await register(");
    expect(src).toContain("await login(");
    expect(src).toContain("await loginWith2FA(");
    expect(src).toContain('"/api/auth/forgot-password"');
  });

  test("never shows text from the URL — only fixed messages", () => {
    expect(src).toContain("OAUTH_ERRORS[key] ??");
    expect(src).not.toMatch(/setError\(\s*url\.searchParams/);
  });

  test("fields say what they are and fill from the password manager", () => {
    expect(src).toContain('autoComplete="email"');
    expect(src).toContain('"new-password"');
    expect(src).toContain('"current-password"');
    expect(src).toContain('autoComplete="one-time-code"');
  });
});

describe("first run", () => {
  const src = readSource("components/welcome/FirstRun.tsx");
  test("baseline contract", () => expectBaselineContract(src));
  test("asks what comes in, what is spoken for, then shows the number", () => {
    expect(src).toContain("What lands in your account each month?");
    expect(src).toContain("What goes out whatever happens?");
    expect(src).toContain("This is the only number the app will ask you to watch.");
    expect(src).toContain("SUPPORTED_CURRENCIES");
    expect(src).toContain('role="radiogroup"');
    expect(src).toContain("I&apos;ll do this later");
  });
  test("the number is worked out the way Today works it out", () => {
    expect(src).toContain("const perDay = daysLeft > 0 ? Math.floor(yours / daysLeft) : yours;");
  });
  test("fixed costs become monthly repeating payments in one settings write", () => {
    expect(src).toContain('frequency: "monthly"');
    expect(src.match(/void updateSettings\(updates\)/g)?.length).toBe(1);
  });
});

describe("lock screen", () => {
  const src = readSource("components/welcome/PinUnlock.tsx");
  test("baseline contract", () => expectBaselineContract(src));
  test("uses the same keypad the PIN was set on, and covers the app", () => {
    expect(src).toContain("<PinPad");
    expect(readSource("components/you/LockScreen.tsx")).toContain('from "./PinPad"');
    expect(src).toContain('aria-modal="true"');
    expect(src).toContain('position: "fixed", inset: 0');
  });
  test("signing out from a forgotten PIN also turns the PIN off", () => {
    expect(readSource("components/layout/AppShell.tsx")).toMatch(/pinLock\.disablePin\(\);\s*void logout\(\);/);
  });
});

describe("Home slips", () => {
  const card = readSource("components/home/HomeSlipCard.tsx");
  test("baseline contract", () => expectBaselineContract(card));
  test("each slip is a labelled region and leaves with a motion", () => {
    expect(card).toContain("aria-label={");
    expect(readSource("components/paper/paper.css")).toContain(".es-slip-out");
  });
  test("an under-budget month is not stamped in the over red", () => {
    expect(card).toContain('{ color: "var(--ok)" }');
  });
});

describe("error pages", () => {
  test("error, not-found and the boundary share one paper page", () => {
    expect(readSource("app/error.tsx")).toContain("<Mishap");
    expect(readSource("app/not-found.tsx")).toContain("<Mishap");
    expect(readSource("components/ui/ErrorBoundary.tsx")).toContain("<Mishap");
    expectBaselineContract(readSource("components/paper/Mishap.tsx"));
    // Mishap is the torn-receipt NoticePage, shared with every page reached
    // from an email; its drawing is decoration, hidden from screen readers.
    expect(readSource("components/paper/Mishap.tsx")).toContain('<NoticePage art="torn"');
    expect(readSource("components/paper/Art.tsx")).toContain('"aria-hidden": true');
  });
});

describe("one daily number", () => {
  test("Home divides what is free after recurring still to come, like Month", () => {
    const home = readSource("components/home/useHomeLedger.ts");
    expect(home).toContain("const free = subMoney(subMoney(remaining, committedToCome), room);");
    expect(home).toContain("Math.floor(free / daysRemaining)");
    expect(readSource("components/month/MonthScreen.tsx")).toContain("free: ledger.spine.headroom - ledger.spine.overBy");
  });

  test("auto-logged recurring payments are named in Home's own toast", () => {
    const home = readSource("components/home/HomeScreen.tsx");
    expect(home).toContain("useRecurringExpenses(currentMonth, currentYear, onAutoLogged)");
    expect(readSource("hooks/useRecurringExpenses.ts")).not.toContain("useToast");
  });
});
