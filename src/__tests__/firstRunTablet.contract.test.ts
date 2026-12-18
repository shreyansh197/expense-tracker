/// <reference types="jest" />
/**
 * The short first run on an iPad (700pt and wider, portrait or landscape;
 * Split View below 700 stays the phone app): the layout rules, pinned in
 * source. Files: FirstRun.tsx (+ folds.css), HomeScreen.tsx and
 * FinishSetupCard.tsx (+ paper.css), the Sheet in you/parts.tsx, the
 * empty-category state in MorphExpenseForm.tsx.
 */
import { readSource, stripComments } from "./helpers/contractAssertions";

const folds = readSource("components/paper/folds.css");
const paper = readSource("components/paper/paper.css");
const firstRun = readSource("components/welcome/FirstRun.tsx");
const home = readSource("components/home/HomeScreen.tsx");
const card = readSource("components/home/FinishSetupCard.tsx");
const parts = readSource("components/you/parts.tsx");
const form = readSource("components/home/MorphExpenseForm.tsx");

const block = (css: string, open: string) => {
  const i = css.indexOf(open);
  expect(i).toBeGreaterThan(-1);
  return css.slice(i, css.indexOf("\n}\n", i) + 3);
};

describe("first run, the story, on a tablet", () => {
  test("the story is built from the .es-fr classes the CSS styles", () => {
    for (const c of ["es-fr", "es-fr-q", "es-fr-gap", "es-fr-act", "es-fr-paper"]) expect(firstRun).toContain(c);
  });

  test("one centred column: min(560px, window - 160px), from 700 up, in either orientation", () => {
    const b = block(folds, "@media (min-width: 700px) {\n  .es-fr {");
    expect(b).toContain("width: min(560px, calc(100vw - 160px)) !important;");
    expect(b).toContain("justify-content: flex-start;");
    expect(folds).not.toMatch(/\.es-fr \{[^}]*grid-template-areas/);
    expect(folds).not.toMatch(/orientation: landscape\) \{\s*\.es-fr \{/);
  });

  test("content starts about 10% down", () => {
    expect(folds).toContain("padding-top: calc(10dvh + env(safe-area-inset-top, 0px)) !important;");
  });

  test("the question is 44px under 900 wide and 52px from 900", () => {
    expect(folds).toMatch(/@media \(min-width: 700px\) \{[\s\S]*?\.es-fr-q:is\(h1\) \{\s*font-size: 44px !important;/);
    expect(folds).toMatch(/@media \(min-width: 900px\) \{\s*\.es-fr-q:is\(h1\) \{\s*font-size: 52px !important;/);
  });

  test("the daily number is drawn large and fields never stretch past the column", () => {
    expect(folds).toContain("font-size: 132px !important;");
    expect(folds).toMatch(/\.es-fr-act,\s*\.es-fr-paper \{\s*width: 100%;/);
  });

  test("a short landscape window tightens, and nothing under 700 changes", () => {
    expect(folds).toMatch(/min-width: 700px\) and \(max-height: 860px\) \{\s*\.es-fr \{/);
    // the phone rule is the unqualified one: a single 440px column
    expect(folds).toMatch(/\n\.es-fr \{\n  display: flex;\n  flex-direction: column;\n  max-width: 440px;\n\}/);
  });
});

describe("first run, the two questions, on a tablet", () => {
  test("the screens are built from the .es-fr2 classes the CSS styles", () => {
    for (const c of ["es-fr2", "es-fr2-grid", "es-fr2-card", "es-fr2-aside", "es-fr2-act", "es-fr2-gap", "es-fr2-brand", "es-fr2-foot"]) {
      expect(firstRun).toContain(c);
      expect(folds).toContain(`.${c}`);
    }
  });

  test("phone: the card dissolves so the aside can sit between the field and the buttons", () => {
    expect(folds).toMatch(/\.es-fr2-card \{\s*display: contents;/);
    expect(folds).toMatch(/\.es-fr2-aside \{\s*order: 2;/);
    expect(folds).toMatch(/\.es-fr2-act \{\s*order: 5;/);
  });

  test("an iPad draws the card: 620 wide in portrait, beside the ring and the working in landscape", () => {
    const b = block(folds, "@media (min-width: 700px) {\n  .es-fr2 {");
    expect(b).toContain("width: min(620px, 100%);");
    expect(b).toContain("border-radius: 24px;");
    expect(folds).toMatch(/min-width: 700px\) and \(orientation: landscape\) \{\s*\.es-fr2-grid \{\s*grid-template-columns: minmax\(0, 494px\) minmax\(0, 424px\);/);
  });

  test("there is no step 2 on any layout: the markup and the CSS for it are gone", () => {
    expect(firstRun).not.toContain("es-fr2-s2");
    expect(firstRun).not.toContain("es-fr2-ls");
    expect(firstRun).not.toContain("NumberCalc");
    expect(folds).not.toContain("es-fr2-s2");
    expect(folds).not.toContain("es-fr2-ls");
    expect(folds).not.toContain("es-fr2-ring-");
  });

  test("the skip link and the fields are 44pt or more, and body is 17 on an iPad", () => {
    expect(folds).toMatch(/\.es-fr2-link \{\s*min-height: 44px;/);
    expect(folds).toMatch(/\.es-fr2-field \{[^}]*min-height: 48px;/);
    expect(folds).toMatch(/\.es-fr2-body \{\s*font-size: 17px;/);
  });

  test("the safe areas are kept on every edge", () => {
    expect(folds).toMatch(/\.es-fr2 \{[^}]*env\(safe-area-inset-top, 0px\)[^}]*env\(safe-area-inset-right, 0px\)[^}]*env\(safe-area-inset-bottom, 0px\)[^}]*env\(safe-area-inset-left, 0px\)/);
  });
});

describe("Today with Finish setting up, on a tablet", () => {
  test("HomeScreen moves the card to the right column on a tablet and marks the sheet", () => {
    expect(home).toContain("setupCardState(setupSettings)");
    expect(home).toContain('const setupSide = (firstDays || setupOpen) && tier !== "phone";');
    expect(home).toContain('data-setup={setupSide ? "" : undefined}');
    expect(home).toContain("{mounted && !cardInSide && <FinishSetupCard");
    expect(home).toContain("{mounted && cardInSide && <FinishSetupCard");
    // the right column holds the quick log first, then the card
    const side = home.slice(home.indexOf('<div className="es-today-side">'));
    expect(side.indexOf("<QuickLogRow")).toBeGreaterThan(-1);
    expect(side.indexOf("<QuickLogRow")).toBeLessThan(side.indexOf("<FinishSetupCard"));
  });

  test("two equal columns with a 36px gap at any width from 700", () => {
    const b = block(paper, "@media (min-width: 700px) {\n  .es-sheet.es-today[data-setup] {");
    expect(b).toContain("grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);");
    expect(b).toContain("column-gap: 36px;");
    expect(b).toContain(".es-today[data-setup] .es-peek {\n    display: none;");
  });

  test("the card's buttons, its fields and its 'Not now' are 44pt or more", () => {
    expect(card).toContain('className="es-finish"');
    expect(paper).toMatch(/\.es-setup-cta \{[^}]*min-height: 52px;/);
    expect(paper).toMatch(/\.es-boxfield-in \{[^}]*min-height: 48px;/);
    expect(paper).toMatch(/\.es-finish-later \{[^}]*min-height: 44px;/);
    expect(readSource("components/paper/folds.css")).toMatch(/\.es-fr2-link \{\s*min-height: 44px;/);
    expect(readSource("components/you/RuleForm.tsx")).toContain("minHeight: 44");
  });

  test("in landscape the first days are three columns: ring, quick log and card, receipt", () => {
    expect(paper).toMatch(/\.es-sheet\.es-today\[data-setup\]:has\(\.es-first-rec\) \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  });
});

describe("the setup sheets and the empty-category form on a tablet", () => {
  test("the sheet is already a centred dialog, 560px at most, from 700", () => {
    expect(paper).toMatch(/\.es-sheet-panel \{[^}]*width: min\(560px, calc\(100vw - 48px\)\);/);
    expect(paper).toContain("transform: translate(-50%, -50%);");
  });

  test("focus, Escape and the dialog role are untouched", () => {
    const code = stripComments(parts);
    expect(code).toContain('role="dialog"');
    expect(code).toContain('aria-modal="true"');
    expect(code).toContain('if (e.key === "Escape") close.current();');
    expect(code).toContain("panel.current.focus()");
  });

  test("the close button is 44pt on a tablet", () => {
    expect(parts).toContain('className="es-press es-sheet-close"');
    expect(paper).toMatch(/\.es-sheet-panel \.es-sheet-close \{\s*width: 44px !important;\s*height: 44px !important;/);
  });

  test("the add-a-category field is held to 560px and 44pt tall", () => {
    expect(form).toContain('className="es-first-cat" role="group" aria-label="Category"');
    expect(paper).toMatch(/\.es-first-cat \{\s*max-width: 560px;/);
    expect(paper).toMatch(/\.es-first-cat input,\s*\.es-first-cat button \{\s*height: 44px !important;/);
  });
});
