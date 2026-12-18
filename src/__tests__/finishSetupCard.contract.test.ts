/// <reference types="jest" />
/**
 * Finish setting up: the card on Today, the shared rule form, and the
 * zero-category states that a new account starts in.
 */
import { readSource, expectBaselineContract } from "./helpers/contractAssertions";

describe("Finish setting up card", () => {
  const card = readSource("components/home/FinishSetupCard.tsx");

  test("baseline contract", () => expectBaselineContract(card));

  test("categories are made inside the form, through the one sync-safe door", () => {
    expect(card).toContain("useAddCategory");
    expect(card).toContain("onAddCategory={addCategory}");
    expect(readSource("components/you/RuleForm.tsx")).toContain("CATEGORY_SUGGESTIONS");
    expect(readSource("components/you/RuleForm.tsx")).toContain('role="group" aria-label="Category"');
    expect(card).not.toContain("DEFAULT_CATEGORIES_META");
  });

  test("repeating payments use the same form as You > Repeating", () => {
    expect(card).toContain("<RuleForm");
    expect(readSource("components/you/RuleForm.tsx")).toContain("+ New category");
    expect(card).toContain("setup");
    expect(readSource("components/you/RuleForm.tsx")).toContain('aria-label="Common fixed costs"');
    expect(card).toContain("getSettingsSnapshot()");
    expect(card).toContain("isSeeded()");
  });

  test("can be hidden, and 'nothing repeats' is remembered", () => {
    expect(card).toContain("Not now. It stays in You.");
    expect(card).toContain("SETUP_CLOSED");
    expect(card).toContain("SETUP_NO_RECURRING");
    expect(card).toContain('role="alert"');
  });

  test("Today shows it, and You brings it back", () => {
    expect(readSource("components/home/HomeScreen.tsx")).toContain("<FinishSetupCard");
    const you = readSource("components/you/YouScreen.tsx");
    expect(you).toContain('label="Finish setting up"');
    expect(you).toContain("withoutMarker(");
  });
});

describe("the one card", () => {
  const card = readSource("components/home/FinishSetupCard.tsx");
  test("one titled card with its form inline, no rows and no count", () => {
    expect(card).toContain("FINISH SETTING UP");
    expect(card).toContain('aria-label="Finish setting up"');
    expect(card).toContain('className="es-finish"');
    expect(card).not.toContain("OF 2");
    expect(card).not.toContain("es-finish-row");
    expect(card).not.toContain("<Sheet");
  });
  test("closing with Done tells Today, so the number can drop", () => {
    expect(card).toContain("onRulesAdded?.()");
    expect(card).toContain("const done = () =>");
    expect(card).toContain("onRulesTaskOpen?.();");
  });
  test("after a save: what was added, 'Add another' and 'Done'", () => {
    expect(card).toContain('aria-label="Added so far"');
    expect(card).toContain("Add another");
    expect(card).toContain(">\n                Done\n");
  });
  test("the card keeps drawing while a cost was just saved, until Done", () => {
    expect(card).toContain("if (!state.show && !reminder && !mid) return null;");
  });
});

describe("shared rule form", () => {
  const form = readSource("components/you/RuleForm.tsx");
  test("baseline contract", () => expectBaselineContract(form));
  test("validated in one place, and says so when there is no category (You > Recurring)", () => {
    expect(form).toContain("buildRecurringRule(");
    expect(form).toContain('setup ? "" : String(new Date().getDate())');
    expect(form).toContain("Add a category first.");
    // the Finish setting up version needs a category the person picked or made; it never makes one
    const setup = form.slice(form.indexOf("if (setup && !rule) {"), form.indexOf("return (\n    <>\n      <AmountField"));
    expect(setup).not.toContain("Add a category first.");
    expect(setup).not.toContain("disabled={categories.length === 0}");
    expect(setup).toContain("Ones already paid this month are logged on their day, so nothing is counted twice.");
    expect(setup).not.toContain("count as");
    expect(form).not.toMatch(/MAX_AMOUNT\b/);
    expect(readSource("components/you/RecurringScreen.tsx")).toContain('from "./RuleForm"');
  });
});

describe("fixed costs and categories", () => {
  const card = readSource("components/home/FinishSetupCard.tsx");
  test("saving writes the rule and the start-month estimate, never a category", () => {
    expect(card).toContain("planStartMonth(snap, { recurringExpenses }, new Date())");
    expect(card).not.toContain("customCategories: [");
    expect(card).not.toContain("Bills");
  });
  test("there is no categories step to send anyone to", () => {
    expect(card).not.toContain("categoriesDone");
    expect(card).not.toContain("SETUP_CATEGORIES");
  });
});

describe("with no categories", () => {
  test("the Add form asks for one and cannot log without it", () => {
    const form = readSource("components/home/MorphExpenseForm.tsx");
    expect(form).toContain("Add a category first");
    expect(form).toContain("useAddCategory");
    expect(form).toContain("if (value <= 0 || !category) return;");
  });
  test("the quick-log row offers the first category", () => {
    expect(readSource("components/home/QuickLogRow.tsx")).toContain("onEmpty");
  });
  test("categories list only built-ins deleted with past entries, never the unused ones", () => {
    const src = readSource("components/you/CategoriesScreen.tsx");
    expect(src).toContain("Deleted, still on past entries");
    expect(src).toContain("hiddenMeta.filter((c) => (counts[c.id] ?? 0) > 0)");
    expect(src).not.toContain("Ready-made, not in use");
  });
  test("imports wait for a category", () => {
    expect(readSource("components/you/DataScreen.tsx")).toContain("Add a category first — imported rows need somewhere to go.");
    expect(readSource("components/you/StatementImport.tsx")).toContain("Add a category first");
  });
});

describe("after Not now: the calm reminder on Today", () => {
  const card = readSource("components/home/FinishSetupCard.tsx");
  const css = readSource("components/paper/paper.css");
  test("the card hands over to a one-line reminder until setup is complete, and the link brings the card back", () => {
    expect(card).toContain("setupReminder(state)");
    expect(card).toContain('className="es-btn es-finish-nudge" onClick={reopen}');
    expect(card).toContain("withoutMarker(getSettingsSnapshot().dismissedRecurringSuggestions, SETUP_CLOSED)");
    expect(card).toContain("{reminder.action}");
    // it lives in the card's own slot, so nothing else on Today moves when it appears
    expect(card).toMatch(/if \(!state\.show && !reminder && !mid\) return null;/);
  });
  test("it is quiet: small text in the ink tokens, accent only on the link, and a 44px target", () => {
    const nudge = css.slice(css.indexOf("\n.es-finish-nudge {"), css.indexOf(".es-finish-later {"));
    expect(nudge.match(/min-height: 44px;/g)?.length).toBe(1);
    expect(nudge).toContain("font-size: 14px;");
    expect(nudge).toContain("color: var(--ink-2);");
    expect(nudge).toContain("color: var(--accent-text);");
    expect(nudge).not.toMatch(/animation|background|border:|border(?!-box)|box-shadow/);
  });
});
