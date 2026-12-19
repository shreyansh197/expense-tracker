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

  test("signed out → the paper sign-in; first run → one question; locked → the paper keypad", () => {
    expect(shell).toContain("if (!isAuthenticated) return <SignInScreen />;");
    expect(shell).toContain("<FirstRun");
    expect(shell).toContain("<PinUnlock");
  });

  test("a returning user with a budget is never asked for one again", () => {
    expect(shell).toContain('"expenstream-tutorial-seen"');
    expect(shell).toContain("(!setupSeen && account === \"new\")");
    expect(shell).toContain("isReturningAccount(");
  });

  test("a new account is set up from the sign-in answer, once its settings are here", () => {
    const read = shell.slice(shell.indexOf("function readSetupSeen"), shell.indexOf("function subscribeSetupSeen"));
    expect(read).not.toContain("PENDING_BUDGET_KEY");
    // the account is classified first, then (and only for a new account) set up from the answer, and marked seen
    const classify = shell.indexOf("isReturningAccount(getSettingsSnapshot()");
    const setup = shell.indexOf("setupFromSignIn(getSettingsSnapshot(), { ...updates, spentSoFar }, new Date())");
    expect(classify).toBeGreaterThan(-1);
    expect(setup).toBeGreaterThan(classify);
    const branch = shell.slice(setup, shell.indexOf("if (returning) {", setup));
    expect(branch).toContain("void updateSettings(fromSignIn)");
    expect(branch).toContain("clearPendingBudget(uid)");
    expect(branch).toContain("markSetupSeen(uid)");
    // and it stays behind the wait for the account's own settings
    expect(shell.indexOf("waitForSeeded(20_000)")).toBeLessThan(setup);
  });

  test("a new account is told so only once its own settings are here; its budget waits per account", () => {
    expect(shell).toContain("stashPendingBudget(uid");
    expect(shell).toContain("waitForSeeded(");
    expect(shell).toContain('fresh={account === "new"}');
    expect(shell).toContain("if (!(getSettingsSnapshot().salary > 0)) void updateSettings(updates);");
    expect(shell).toContain("waitForFirstPull()");
  });

  test("the setup flag is kept per user", () => {
    expect(shell).toContain("const setupKey = (uid: string)");
    expect(shell).toContain("markSetupSeen(uid)");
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
  test("asks what comes in, only for someone who never answered, and goes straight to Today", () => {
    expect(src).toContain("{FIRST_QUESTION.question}");
    expect(src).toContain("{FIRST_QUESTION.body}");
    expect(src).toContain("{FIRST_QUESTION.cta}");
    expect(src).toContain("YOUR MONTH");
    expect(src).toContain("EACH MONTH");
    // the old question, the two steps and the second screen are gone
    for (const gone of ["What is left to live on", "LEFT FOR", "STEP 1 OF 2", "STEP 2 OF 2", "Here is your number, for now", "Go to Today", "EXAMPLE_LEFT", "FIRST_RUN_HINT_PREFILLED", "<Bars", "nextStrip"]) {
      expect(src).not.toContain(gone);
    }
    expect(src).toContain("SUPPORTED_CURRENCIES");
    expect(src).toContain('role="radiogroup"');
    expect(src).toContain("Skip for now");
  });
  test("the field starts empty: an example in the placeholder, never a value, and never pre-filled", () => {
    expect(src).toContain('placeholder={INCOME_EXAMPLE[code] ?? INCOME_EXAMPLE.INR}');
    expect(src).toContain('const [income, setIncome] = useState("");');
    expect(src).not.toContain("initialIncome");
    expect(src).not.toContain("prefilled");
    expect(src).not.toMatch(/useState\(["']55,?000["']\)/);
    expect(src).toContain("disabled={!incomeOk || saving}");
    expect(src).toContain('{meta.symbol}?');
  });
  test("the hint says what happens to it and that it can change", () => {
    expect(src).toContain("We share it over the rest of {monthName}. EMI, SIP and rent come off later. You can change it in You.");
    expect(src).toContain('aria-describedby="es-fr-left-help"');
    expect(src).toContain("<strong>We share it over the days left</strong>");
    expect(src).toContain("Today gets its share, and so does every day after.");
    expect(src).toContain("<strong>You add EMI, SIP and rent</strong>");
    expect(src).toContain("Your number comes down to what is really yours.");
  });
  test("the line under the field is the same even share as the sign-in screen and Today", () => {
    expect(src).toContain("startShare({ income: incomeValue, rules, now, spentSoFar: asksSpent ? spentKnown : undefined })");
    expect(src).toContain("<IncomeWorking");
    expect(src).not.toContain("const perDay =");
  });
  test("the answer goes straight to Today; a failure keeps it and says so plainly", () => {
    expect(src).toContain("Couldn't reach your account yet. Your answer is kept. Try again.");
    expect(src).not.toContain("Try Next again");
    expect(src).toMatch(/setSaving\(false\);\s*onDone\(\);/);
  });
  test("one answer is one settings write, from a fresh snapshot, after the account's settings have arrived", () => {
    expect(src.match(/void updateSettings\(updates\)/g)?.length).toBe(1);
    expect(src).toContain("planFirstRun(getSettingsSnapshot(), { income: incomeValue, currency: code, fresh, now: new Date(), spentSoFar: asksSpent ? spentKnown : undefined })");
    expect(src).toContain("waitForSeeded(");
    expect(src).toContain("MAX_ENTRY_AMOUNT");
    expect(src).not.toMatch(/MAX_AMOUNT\b/);
  });
  test("categories and repeating payments are no longer asked here", () => {
    expect(src).not.toContain("FIXED_SUGGESTIONS");
    expect(src).not.toContain('aria-label="Categories you\'ll use"');
    expect(src).not.toContain("planOnboarding");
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
    expect(home).toContain("const free = subMoney(remaining, committedToCome);");
    expect(home).toContain("Math.floor(free / daysCounted)");
    expect(readSource("components/month/MonthScreen.tsx")).toContain("free: ledger.spine.headroom - ledger.spine.overBy");
  });

  test("auto-logged recurring payments are named in Home's own toast", () => {
    const home = readSource("components/home/HomeScreen.tsx");
    expect(home).toContain("useRecurringExpenses(currentMonth, currentYear, onAutoLogged)");
    expect(readSource("hooks/useRecurringExpenses.ts")).not.toContain("useToast");
  });
});

describe("amount grouping follows the currency", () => {
  test("the add form and sign-in number no longer hard-code en-IN", () => {
    expect(readSource("components/home/MorphExpenseForm.tsx")).not.toContain('toLocaleString("en-IN")');
    expect(readSource("components/welcome/SignInScreen.tsx")).not.toContain('toLocaleString("en-IN")');
    expect(readSource("components/welcome/Odometer.tsx")).toContain("toLocaleString(locale)");
  });
  test("the sign-in daily number is the even share of the rest of the month over the days after today, like Today", () => {
    const src = readSource("components/welcome/SignInScreen.tsx");
    expect(src).toContain("startShare({ income, rules: [], now: new Date(), spentSoFar })");
    expect(src).toContain("Math.max(1, s.daysLeft)");
    expect(src).not.toContain("now.getDate() + 1");
    expect(src).not.toContain("Math.max(1, dim - now.getDate())");
  });
});
