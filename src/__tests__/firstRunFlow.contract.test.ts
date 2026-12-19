/// <reference types="jest" />
/**
 * The first-session flow, end to end (docs/CONTRACT_TESTS.md): the money
 * question is asked once, on the sign-in screen; first run only tells the
 * story (and keeps its question for someone who never answered); nobody who
 * already has an account is asked anything; and nothing on screen promises
 * what the code does not do.
 */
import * as fs from "fs";
import * as path from "path";
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";
import {
  FIRST_QUESTION,
  PENDING_BUDGET_KEY,
  clearPendingBudget,
  isReturningAccount,
  planFirstRun,
  readPendingBudget,
  setupFromSignIn,
  stashPendingBudget,
  startShare,
  SETUP_DUE,
} from "@/lib/onboarding";

const shell = readSource("components/layout/AppShell.tsx");
const signIn = readSource("components/welcome/SignInScreen.tsx");
const firstRun = readSource("components/welcome/FirstRun.tsx");
const home = readSource("components/home/HomeScreen.tsx");
const desk = readSource("components/welcome/AuthDesk.tsx");

const blank = { salary: 0, currency: "INR", hiddenDefaults: [] as string[], dismissedRecurringSuggestions: [] as string[], recurringExpenses: [], customCategories: [] };
const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  });
});

describe("IncomeWorking", () => {
  test("baseline contract", () => expectBaselineContract(readSource("components/welcome/IncomeWorking.tsx")));
});

describe("asked once, in the same words, in every place it is asked", () => {
  test("sign-in, first run and Today's panel all say the one question", () => {
    expect(signIn).toContain("{FIRST_QUESTION.question}");
    expect(firstRun).toContain("{FIRST_QUESTION.question}");
    expect(home).toContain("{FIRST_QUESTION.question}");
    expect(FIRST_QUESTION.question).toBe("How much comes in each month?");
  });
  test("the field is named for a screen reader from the same constant", () => {
    expect(signIn).toContain("aria-label={FIRST_QUESTION.aria}");
    expect(firstRun).toContain("FIRST_QUESTION.aria");
  });
  test("the old question and the false promises are gone from every component", () => {
    const dir = path.resolve(__dirname, "../components");
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
    const files = walk(dir).filter((f) => /\.(tsx|ts)$/.test(f));
    const banned = [
      "What can you spend this month",
      "left to live on",
      "How much can you spend",
      "No account needed",
      "Back up and sync — optional",
      "count as {symbol}0",
      "Try Next again",
      "never double-counts",
      "before rent, EMI and SIP",
      "Set up the number",
      "Add recurring expenses",
    ];
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      for (const b of banned) expect({ file: path.basename(f), has: src.includes(b), b }).toEqual({ file: path.basename(f), has: false, b });
    }
  });
  test("the iPad art says an account keeps it, and no longer says optional", () => {
    expect(desk).toContain('sub: "An account keeps it"');
    expect(desk).not.toContain("optional");
    expect(desk).toContain("A MONTH");
    expect(desk).toContain("{props.restLabel}");
  });
  test("the stale comments that said the opposite are gone", () => {
    expect(signIn).not.toContain("never asked twice");
    expect(shell).not.toContain("only pre-fills");
    expect(shell).not.toContain("pre-fills the first question");
  });
});

describe("a new account: email and Google both leave the same answer, and it is applied once", () => {
  const now = new Date(2026, 11, 12, 10);
  test("both paths stash before leaving the screen", () => {
    const google = signIn.slice(signIn.indexOf("const toGoogle = () => {"), signIn.indexOf("const submit = async"));
    expect(google.indexOf("stashBudget()")).toBeGreaterThan(-1);
    expect(google.indexOf("stashBudget()")).toBeLessThan(google.indexOf('window.location.href = "/api/auth/google"'));
    const email = signIn.slice(signIn.indexOf("const submit = async"), signIn.indexOf("const verify = async"));
    expect(email.indexOf("stashBudget()")).toBeLessThan(email.indexOf("await register("));
    expect(signIn).toContain("localStorage.setItem(PENDING_BUDGET_KEY, JSON.stringify({ salary: daily.income, currency: cc, ...(spentSoFar !== undefined ? { spentSoFar } : {}) }))");
  });
  test("what the shell reads back is what the sign-in screen wrote, and a new account is set up from it in one write", () => {
    store.set(PENDING_BUDGET_KEY, JSON.stringify({ salary: 55000, currency: "INR" }));
    const waiting = JSON.parse(store.get(PENDING_BUDGET_KEY) as string);
    const patch = setupFromSignIn(blank, waiting, now);
    expect(patch).toMatchObject({ salary: 55000, monthlyBudgets: { "2026-12": 35483.87 } });
    expect(patch?.dismissedRecurringSuggestions).toContain(SETUP_DUE);
    expect(patch?.hiddenDefaults?.length).toBeGreaterThan(0);
  });
  test("the answer's currency is applied too", () => {
    expect(setupFromSignIn(blank, { salary: 4000, currency: "USD" }, now)?.currency).toBe("USD");
  });
  test("nothing waiting (skipped, or no storage) means no write: first run asks once instead", () => {
    expect(setupFromSignIn(blank, {}, now)).toBeNull();
    expect(setupFromSignIn(blank, { salary: 0 }, now)).toBeNull();
    expect(setupFromSignIn(blank, { currency: "USD" }, now)).toBeNull();
  });
  test("the shell leaves first run's question out once the answer is applied, and plays the story", () => {
    expect(shell).toContain("markSetupSeen(uid)");
    expect(shell).toContain('<FirstRun start="story"');
    expect(shell).toContain('start={setupAsked || storySeen ? "setup" : "intro"}');
  });
});

describe("existing users are asked nothing and lose nothing", () => {
  test("an account with a budget, rules, categories, a setup marker or entries is returning", () => {
    expect(isReturningAccount({ ...blank, salary: 40000 }, 0)).toBe(true);
    expect(isReturningAccount(blank, 12)).toBe(true);
  });
  test("a returning account is never set up from a waiting answer, and the old branch is untouched", () => {
    expect(shell).toContain("const fromSignIn = returning ? null : setupFromSignIn(");
    expect(shell).toContain("if (!(getSettingsSnapshot().salary > 0)) void updateSettings(updates);");
    expect(shell).toContain("if (returning) {\n          clearPendingBudget(uid);\n          markSetupSeen(uid);");
    expect(shell).toContain('(!setupSeen && account === "new")');
  });
  test("what they already have is never rewritten: with a salary, a skip changes nothing", () => {
    expect(planFirstRun({ ...blank, salary: 40000 }, { currency: "INR", fresh: false, pendingSalary: 55000, now: new Date(2026, 11, 12) })).toEqual({});
  });
  test("a returning device opens on Welcome back, because the account already has its answer", () => {
    expect(signIn).toContain("const [signedInBefore] = useState(hasSignedInBefore)");
    expect(signIn).toContain("useState(signedInBefore)");
    expect(shell).toContain("localStorage.setItem(SIGNED_IN_BEFORE_KEY");
    const wipe = readSource("lib/localWipe.ts");
    expect(wipe).not.toContain("signed-in-before");
  });
});

describe("offline or slow first run", () => {
  test("the shell waits for the account's own settings and tries again; the answer is kept per account meanwhile", () => {
    expect(shell).toContain("waitForSeeded(20_000)");
    expect(shell).toContain("setCheckTick((n) => n + 1)");
    expect(shell).toContain("stashPendingBudget(uid, { ...updates, ...(spentSoFar !== undefined ? { spentSoFar } : {}) })");
    stashPendingBudget("u1", { salary: 55000, currency: "INR" });
    expect(readPendingBudget("u1")).toEqual({ salary: 55000, currency: "INR" });
    expect(readPendingBudget("u2")).toBeNull();
    clearPendingBudget("u1");
    expect(readPendingBudget("u1")).toBeNull();
  });
  test("Today shows the waiting number, with no question and no button, until the account is reached", () => {
    expect(home).toContain("Setting up");
    expect(home).toContain("Your number appears as soon as your account is reached.");
    expect(home).toContain("readPendingBudget(user?.id)");
    const waiting = home.slice(home.indexOf("waiting ? ("), home.indexOf(") : ("));
    expect(waiting).not.toContain("<button");
    expect(home).toContain("Set up my number");
    expect(home).toContain("Once you say, this screen shows what you can spend a day for the rest of the month.");
  });
  test("first run's save waits for the account's settings and keeps what was typed", () => {
    expect(firstRun).toContain("!isSeeded() && !(await waitForSeeded(10_000))");
    expect(firstRun).toContain("Your answer is kept. Try again.");
  });
});

describe("back from the number step", () => {
  test("goes back to the income question and clears the demo taps", () => {
    const step = signIn.slice(signIn.indexOf('step === "number" && ('), signIn.indexOf('step === "email" && ('));
    expect(step).toContain('go("budget")');
    expect(step).toContain("setSpent(0)");
    expect(step).toContain("<Back");
  });
});

describe("skipping", () => {
  test("on the sign-in screen, 'Answer this later' opens the account sheet with nothing stashed", () => {
    expect(signIn).toContain("Answer this later");
    expect(signIn).toContain("openSheet(false, false)");
    expect(signIn).toContain("localStorage.removeItem(PENDING_BUDGET_KEY)");
    expect(signIn).toContain("setSkipped(!stash)");
  });
  test("in first run, skipping saves no number the person did not give, and a waiting answer still counts", () => {
    expect(planFirstRun(blank, { currency: "INR", fresh: true, now: new Date(2026, 11, 12) })).not.toHaveProperty("salary");
    expect(planFirstRun(blank, { currency: "INR", fresh: true, pendingSalary: 55000, now: new Date(2026, 11, 12) }).salary).toBe(55000);
    expect(firstRun).toContain("pendingSalary: pending?.salary, now: new Date()");
  });
  test("with no number at all, Today asks (and the Finish setting up card stays reachable)", () => {
    expect(home).toContain("const needsBudget = mounted && ledger.budget <= 0;");
    expect(home).toContain("window.dispatchEvent(new Event(FIRST_RUN_EVENT))");
  });
});

describe("the number is kept in step wherever fixed costs or income change", () => {
  const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  test("every write of recurringExpenses or salary in a component sits next to planStartMonth(", () => {
    const dir = path.resolve(__dirname, "../components");
    for (const f of walk(dir).filter((x) => x.endsWith(".tsx"))) {
      const src = fs.readFileSync(f, "utf8");
      const writes = src.match(/updateSettings\(\{[^}]*(recurringExpenses|salary)\b/g) ?? [];
      // first run writes through planFirstRun, which is where the estimate is first made
      if (writes.length && !src.includes("planFirstRun(")) expect({ file: path.basename(f), kept: src.includes("planStartMonth(") }).toEqual({ file: path.basename(f), kept: true });
    }
  });
  test("a hand-set figure for the start month removes the estimate's marker", () => {
    const b = readSource("components/you/BudgetScreen.tsx");
    expect(b).toContain("withoutStartMarker(settings.dismissedRecurringSuggestions)");
    expect(b).toContain("planStartMonth(getSettingsSnapshot(), { salary: v }, new Date())");
  });
  test("the day dots use a day's share of what comes in in the start month, not of the estimate", () => {
    const l = readSource("components/home/useHomeLedger.ts");
    expect(l).toContain("getEvenDailyShare(startMonth ? settings.salary : budget, daysInMonth)");
  });
  test("You → Budget has no figure of 0 pre-filled and names what the number is", () => {
    const b = readSource("components/you/BudgetScreen.tsx");
    expect(b).toContain('settings.salary > 0 ? String(settings.salary) : ""');
    expect(b).toContain("What comes in each month. EMI, SIP and rent come off it. A month can have its own figure below.");
    expect(b).toContain("for you, so the days before are an even-share guess. Type what was really there to replace it.");
  });
});

describe("the worked example on 12 December, with the app's own functions", () => {
  test("55,000 coming in: 20 days left, 1,774 a day before fixed costs, 1,225 after EMI 12,000 (20th) and SIP 5,000 (25th)", () => {
    const now = new Date(2026, 11, 12, 10);
    const rule = (id: string, remark: string, amount: number, day: number) => ({ id, remark, amount, day, category: "x", frequency: "monthly" as const, active: true, createdAt: 1 });
    const before = startShare({ income: 55000, rules: [], now });
    const after = startShare({ income: 55000, rules: [rule("e", "EMI", 12000, 20), rule("s", "SIP", 5000, 25)], now });
    expect([before.daysLeft, before.usedBefore, before.budget, before.perDay]).toEqual([20, 19516.13, 35483.87, 1774]);
    expect([after.usedBefore, after.budget, after.committed, after.free, after.perDay]).toEqual([13483.87, 41516.13, 17000, 24516.13, 1225]);
  });
});
