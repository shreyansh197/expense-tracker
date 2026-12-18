/// <reference types="jest" />
/**
 * Finish setting up as ONE card with ONE form: name, amount, day, category
 * (with a "+" that makes one right there), how often. No second step, no
 * Bills made for the person.
 */
jest.mock("@/components/paper/paper.css", () => ({}), { virtual: true });
jest.mock("@/hooks/useSettings", () => ({ useSettings: () => ({ settings: { currency: "INR" }, updateSettings: jest.fn() }) }));
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RuleForm } from "@/components/you/RuleForm";
import { QuickLogRow } from "@/components/home/QuickLogRow";
import { addCategory } from "@/hooks/useAddCategory";
import { setupRuleProblem, categoryForFixed } from "@/lib/fixedCosts";
import { buildRecurringRule } from "@/lib/recurring";
import { DEFAULT_CATEGORIES, getAllCategories } from "@/lib/categories";
import { SETUP_DUE, SETUP_NO_RECURRING, setupCardState } from "@/lib/onboarding";
import { readSource } from "./helpers/contractAssertions";
import type { CategoryMeta, RecurringExpense } from "@/types";

const cat = (id: string, label: string): CategoryMeta => ({ id, label, color: "#123456", bgColor: "#12345620", icon: "Tag" });
const html = (categories: CategoryMeta[]) =>
  renderToStaticMarkup(createElement(RuleForm, { setup: true, rule: null, categories, onAddCategory: () => ({ id: "x" }), onSave: () => {}, onCancel: () => {} }));

describe("no categories yet", () => {
  const out = html([]);
  test("the category row is one swipeable row of ideas, nothing picked, the typed field closed", () => {
    expect(out).toContain('aria-label="Category" class="es-setup-chips es-setup-row"');
    expect(out).not.toContain("NEW CATEGORY");
    expect(out).not.toContain("aria-pressed=\"true\"");
    expect(out).toContain("+ New category"); // the one way to type a category: Today's quick-log button gives way to it
    expect(out).not.toContain("Cancel");
  });
  test("Bills, Food, Travel are ideas in that row, made into a category only when the cost is saved", () => {
    expect(out).toContain(">Bills<");
    expect(out).toContain(">Food<");
    expect(out).toContain(">Travel<");
    const form = readSource("components/you/RuleForm.tsx");
    expect(form).toContain("An idea picked in the category row is made now, with the cost.");
    expect(form).toContain("setPendingCat(sg);");
  });
  test("name ideas and how often are one row each, not wrapped", () => {
    expect(out).toContain('aria-label="Common fixed costs" class="es-setup-chips es-setup-row"');
    expect(out).toContain('aria-label="How often" class="es-setup-chips es-setup-row"');
  });
  test("the day starts empty with 20 as the example", () => {
    expect(out).toMatch(/placeholder="20"/);
    expect(out).not.toMatch(/value="\d+"/);
  });
  test("one button to save, and no 'Done' or 'Add expense' inside the form", () => {
    expect(out).toContain(">Save<");
    expect(out).not.toContain("Add expense");
    expect(out).not.toContain(">Done<");
  });
  test("the fields run in order", () => {
    const at = ["NAME", "AMOUNT", "DAY", "CATEGORY", "HOW OFTEN"].map((k) => out.indexOf(`>${k}<`));
    expect(at.every((i) => i > -1)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});

describe("with categories", () => {
  const out = html([cat("food-abcd", "Food"), cat("home-abcd", "Home")]);
  test("they are chips, none picked, with a closed '+ New category' chip", () => {
    expect(out).toContain("Food");
    expect(out).toContain("Home");
    expect(out).toContain("+ New category");
    expect(out).not.toContain("aria-pressed=\"true\"");
    expect(out).not.toContain("NEW CATEGORY");
  });
});

describe("saving needs a day and a category, in plain words", () => {
  const cats = [cat("food-abcd", "Food")];
  const ok = { amount: "12000", frequency: "monthly", day: "20", category: "food-abcd", categories: cats };
  test("complete is fine", () => expect(setupRuleProblem(ok)).toBeNull());
  test("no category: the message the person reads", () => {
    expect(setupRuleProblem({ ...ok, category: "" })).toBe("Pick a category, or tap + to make one.");
    expect(setupRuleProblem({ ...ok, category: "", categories: [] })).toBe("Pick a category, or tap + to make one.");
  });
  test("a category that is no longer there counts as none", () => {
    expect(setupRuleProblem({ ...ok, category: "gone-1234" })).toBe("Pick a category, or tap + to make one.");
  });
  test("no day on a monthly one", () => {
    expect(setupRuleProblem({ ...ok, day: "" })).toBe("Which day of the month is it due?");
  });
  test("a weekly one needs a date, not a day", () => {
    expect(setupRuleProblem({ ...ok, frequency: "weekly", day: "" })).toBeNull();
  });
  test("amount first, then day, then category", () => {
    expect(setupRuleProblem({ ...ok, amount: "", day: "", category: "" })).toBe("Enter how much it is.");
    expect(setupRuleProblem({ ...ok, day: "", category: "" })).toBe("Which day of the month is it due?");
  });
  test("the form asks the helper before building the rule, and never defaults the day to today", () => {
    const form = readSource("components/you/RuleForm.tsx");
    expect(form).toContain("setupRuleProblem({ amount, frequency, day, category: chosen, categories: cats })");
    expect(form).toContain('setup ? "" : String(new Date().getDate())');
    expect(form).toContain('(setup ? "" : (categories[0]?.id ?? ""))');
  });
});

describe("the + makes a category and picks it", () => {
  test("the new category is added through the one door, and then satisfies the save check", () => {
    let custom: CategoryMeta[] = [];
    const r = addCategory("Rent", { snapshot: () => ({ customCategories: custom, hiddenDefaults: [...DEFAULT_CATEGORIES] }), seeded: () => true, write: (u) => (custom = u.customCategories) });
    expect("id" in r).toBe(true);
    const id = (r as { id: string }).id;
    const visible = getAllCategories(custom, [...DEFAULT_CATEGORIES]);
    expect(visible.map((c) => c.label)).toEqual(["Rent"]);
    expect(setupRuleProblem({ amount: "12000", frequency: "monthly", day: "5", category: id, categories: visible })).toBeNull();
    expect("rule" in buildRecurringRule({ remark: "Rent", amount: "12000", category: id, frequency: "monthly", day: "5", date: "", active: true }, { rule: null, categories: visible, uuid: () => "r1" })).toBe(true);
  });
  test("the form selects what the add returned", () => {
    const form = readSource("components/you/RuleForm.tsx");
    expect(form).toContain("setCategory(r.id);");
    expect(form).toContain("+ New category");
  });
});

describe("never an automatic Bills", () => {
  const card = readSource("components/home/FinishSetupCard.tsx");
  const form = readSource("components/you/RuleForm.tsx");
  test("the card has no virtual Bills, no note and no needsBills branch", () => {
    expect(card).not.toContain("Bills");
    expect(card).not.toContain("needsBills");
    expect(card).not.toContain("categoryNote");
    expect(card).not.toContain("newCustomCategory");
    expect(card).not.toContain("customCategories:");
    expect(form).not.toContain("categoryNote");
  });
  test("saving a fixed cost writes only the rule (and the start-month estimate)", () => {
    expect(card).toContain("planStartMonth(snap, { recurringExpenses }, new Date())");
    expect(card).toContain("categories={visible}");
  });
  test("a suggestion chip picks a category only when the person already has a matching one", () => {
    expect(categoryForFixed("Rent", [])).toBeNull();
    expect(categoryForFixed("SIP", [])).toBeNull();
    expect(categoryForFixed("Rent", [cat("rent-1234", "Rent")])).toBe("rent-1234");
  });
});

describe("the card is done only after a saved cost or 'Nothing repeats'", () => {
  const due = { customCategories: [] as CategoryMeta[], hiddenDefaults: [...DEFAULT_CATEGORIES], recurringExpenses: [] as RecurringExpense[], dismissedRecurringSuggestions: [SETUP_DUE] };
  const rule = { id: "r1", category: "x", amount: 1, day: 5, remark: "Rent", frequency: "monthly", active: true, createdAt: 1 } as RecurringExpense;
  test("making a category does not finish it", () => {
    expect(setupCardState({ ...due, customCategories: [cat("rent-1", "Rent")] }).open).toBe(true);
  });
  test("a saved cost does", () => expect(setupCardState({ ...due, recurringExpenses: [rule] }).open).toBe(false));
  test("'Nothing repeats for me' does", () => expect(setupCardState({ ...due, dismissedRecurringSuggestions: [SETUP_DUE, SETUP_NO_RECURRING] }).open).toBe(false));
  test("the card stays through 'Add another' until Done, then tells Today", () => {
    const card = readSource("components/home/FinishSetupCard.tsx");
    expect(card).toContain("if (!state.show && !reminder && !mid) return null;");
    expect(card).toContain("Add another");
    expect(card).toContain("onRulesAdded?.()");
    expect(card).toContain("onSession?.(mid)");
    expect(readSource("components/home/HomeScreen.tsx")).toContain("(setupState.show || setupSession)");
  });
});

describe("one card, one step", () => {
  const card = readSource("components/home/FinishSetupCard.tsx");
  test("no rows, no count, no sheet, no categories task or event", () => {
    for (const gone of ["OF 2", "es-finish-row", "Add your categories", "<Sheet", "SETUP_CATEGORIES", "es:setup-categories", "categoriesDone"]) expect(card).not.toContain(gone);
    expect(card).toContain("FINISH SETTING UP");
    expect(card).toContain("<RuleForm");
    expect(readSource("components/home/HomeScreen.tsx")).not.toContain("SETUP_CATEGORIES_EVENT");
  });
  test("Not now and Nothing repeats for me stay", () => {
    expect(card).toContain("Not now. It stays in You.");
    expect(card).toContain("Nothing repeats for me");
  });
  test("You > Finish setting up no longer mentions categories; Categories stays in You", () => {
    const you = readSource("components/you/YouScreen.tsx");
    expect(you).not.toContain("Categories and what repeats");
    expect(you).toContain('href="/settings/categories"');
  });
});

describe("Today's quick log has the only category button", () => {
  const ledger = { ranked: [], colors: {}, repeat: null, categoryName: () => "" } as never;
  const row = (onEmpty?: () => void) =>
    renderToStaticMarkup(createElement(QuickLogRow, { ledger, morphingOrigin: null, onPick: () => {}, onRepeat: () => {}, onEmpty, formatCurrency: String }));
  test("with no categories it shows one '+ Add your first category'", () => {
    expect(row(() => {}).match(/Add your first category/g)?.length).toBe(1);
  });
  test("together with the open form there is still one: Today hides the quick log's, the form's '+ New category' is it", () => {
    expect(html([]).match(/\+ (New|Add your first) category/g)?.length).toBe(1);
    expect(readSource("components/home/HomeScreen.tsx")).toContain("{!(setupOpen && quickLogEmpty) && <QuickLogRow");
  });
  test("with the card showing it opens the card's field; with the card gone it takes the normal add path", () => {
    const home = readSource("components/home/HomeScreen.tsx");
    expect(home.match(/setupOpen \? setOpenCategoryNonce\(\(n\) => n \+ 1\) : handleAdd\(el\)/g)?.length).toBe(2);
    expect(home).toContain("openCategoryNonce={openCategoryNonce}");
  });
  test("it is no longer hidden while the card shows with no categories", () => {
    expect(readSource("components/home/HomeScreen.tsx")).not.toContain("noCategoriesYet");
  });
});
