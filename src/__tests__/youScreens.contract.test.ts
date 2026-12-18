/// <reference types="jest" />
import { readSource, stripComments, expectBaselineContract } from "./helpers/contractAssertions";

/**
 * You: the shared parts every settings screen is built from, plus the screens
 * that had no contract of their own — recurring, currency, the PIN pad and
 * the photo mount.
 */
describe("you — shared parts", () => {
  const src = readSource("components/you/parts.tsx");
  const code = stripComments(src);
  const css = readSource("components/paper/paper.css");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("no native focus outline is removed inline", () => {
    expect(code).not.toMatch(/outline:\s*["']none["']/);
  });

  test("text fields show focus: the underline darkens", () => {
    expect(src).toContain("className={`es-bare es-field-line${mono ? \" es-mono\" : \"\"}`}");
    expect(css).toMatch(/\.es-field-line:focus-within\s*\{\s*border-bottom-color: var\(--ink\);/);
  });

  test("amount fields show focus: the rule thickens", () => {
    // Before this, tabbing into an amount changed nothing but the caret.
    expect(src).toContain('className="es-amount-line"');
    expect(css).toMatch(/\.es-amount-line:focus-within\s*\{\s*box-shadow: 0 2px 0 var\(--ink\);/);
  });

  test("the sheet is a modal: named, Escape closes, focus returns", () => {
    expect(src).toContain('role="dialog"');
    expect(src).toContain('aria-modal="true"');
    expect(src).toContain("aria-label={title}");
    expect(src).toContain('e.key === "Escape"');
    expect(src).toContain("back?.focus?.()");
    expect(src).toContain('aria-label="Close"');
    expect(css).toMatch(/\.es-sheet-panel:focus\s*\{\s*outline: none;/);
  });

  test("choices are radios in a group; disclosures say if they are open", () => {
    expect(src).toContain('role="radiogroup"');
    expect(src).toContain('role="radio" aria-checked={on}');
    expect(src).toContain("aria-expanded={expanded}");
  });
});

describe("you — recurring", () => {
  const src = readSource("components/you/RecurringScreen.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("the rule form is shared; its category chips are toggles and colour dots are decoration", () => {
    expect(src).toContain('from "./RuleForm"');
    const form = readSource("components/you/RuleForm.tsx");
    expect(form).toContain("aria-pressed={category === c.id}");
    expect(form).toMatch(/<span aria-hidden="true" style=\{\{ width: 7, height: 7/);
  });
});

describe("you — currency", () => {
  const src = readSource("components/you/CurrencyScreen.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("the currencies are one named radio group", () => {
    expect(src).toContain('<div role="radiogroup" aria-label="Currency">');
    expect(src).toContain("<Choice");
  });
});

describe("you — PIN pad", () => {
  const src = readSource("components/you/PinPad.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("progress is announced as a count, never as the digits", () => {
    expect(src).toContain('role="status"');
    expect(src).toContain("aria-label={`${pin.length} of ${LENGTH} digits entered`}");
  });

  test("a wrong PIN is announced, and delete is named", () => {
    expect(src).toContain('<p role="alert"');
    expect(src).toContain('aria-label={k === "⌫" ? "Delete last digit" : k}');
  });
});

describe("you — photo mount", () => {
  const src = readSource("components/you/PhotoMount.tsx");

  test("meets the baseline contract", () => expectBaselineContract(src));

  test("the photo and its corners are decoration beside the name", () => {
    expect(src).toContain('alt=""');
    expect(src).toMatch(/<span key=\{i\} aria-hidden="true"/);
  });
});
