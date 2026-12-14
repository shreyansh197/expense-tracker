/// <reference types="jest" />
/**
 * The recommended features: the folds, "Should I?", the wishlist, had-to /
 * chose-to, the month and year cards, and catching up from a statement.
 */
import { readSource, expectBaselineContract, expectNoHardcodedHex, expectSemanticClickTargets } from "./helpers/contractAssertions";

const FILES = {
  fold: "components/paper/Fold.tsx",
  ticket: "components/afford/VerdictTicket.tsx",
  afford: "components/afford/AffordSheet.tsx",
  wishlist: "components/wishlist/WishlistScreen.tsx",
  hadChose: "components/month/HadChose.tsx",
  year: "components/year/YearCard.tsx",
  yearScreen: "components/year/YearScreen.tsx",
  yearSlip: "components/home/YearSlip.tsx",
  statement: "components/you/StatementImport.tsx",
};

describe.each(Object.entries(FILES))("%s", (_name, file) => {
  const src = readSource(file);
  test("baseline contract", () => expectBaselineContract(src));
  test("colours come from tokens, never hard-coded", () => expectNoHardcodedHex(src));
  test("anything clickable is a button or link", () => expectSemanticClickTargets(src));
});

describe("the folds", () => {
  const src = readSource(FILES.fold);
  const css = readSource("components/paper/folds.css");
  test("each fold is one labelled image; its drawing is hidden from screen readers", () => {
    expect(src).toContain('role="img"');
    expect(src).toContain("aria-label={label ?? LABEL[kind]}");
    expect(src.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(5);
  });
  test("four folds, four motions, and none of them under reduced motion", () => {
    for (const k of ["es-fold-float", "es-fold-glide", "es-fold-drop", "es-fold-puff"]) expect(css).toContain(`.${k}`);
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{[^}]*\.es-fold-float/);
  });
  test("dark mode has its own paper for the folds", () => {
    expect(css).toContain(":root.dark .es-home");
    expect(css).toContain("--fold-ok-a");
  });
});

describe("should I? and the verdict ticket", () => {
  const ticket = readSource(FILES.ticket);
  const afford = readSource(FILES.afford);
  test("the answer is announced when it changes", () => expect(ticket).toContain('aria-live="polite"'));
  test("the words come from the same place for the log form and the wishlist", () => {
    expect(ticket).toContain("verdictWords(fold, answer, money, remainingDays)");
  });
  test("not yet: keep it for the month it fits, or log it anyway", () => {
    expect(afford).toContain("wishlist.add(");
    expect(afford).toContain('label="Log it anyway"');
  });
  test("the log form only offers it for a new spend dated this month", () => {
    expect(readSource("components/home/MorphExpenseForm.tsx")).toContain("const canAsk = canAskMonth && !seed?.editId && value > 0 && thisMonth;");
  });
  test("every screen's form can ask, not only Today's", () => {
    const form = readSource("components/home/MorphExpenseForm.tsx");
    expect(form).toContain("<AffordSheet");
    expect(form).toContain("canAskMonth = true,");
    expect(readSource("components/home/HomeScreen.tsx")).not.toContain("<AffordSheet");
  });
});

describe("wishlist", () => {
  const src = readSource(FILES.wishlist);
  test("each row says its name, price and when, out loud", () => {
    expect(src).toContain("aria-label={`${i.name}, ${money(i.amount)}, ${s.kind === \"ready\" ? \"ready\"");
  });
  test("removing can be undone", () => expect(src).toContain("restore(gone)"));
  test("buying logs it, then moves it to Got it — what was put by not counted against the month", () => {
    expect(src).toMatch(/await addExpense\([\s\S]*const fromSavings = markBought\(item\.id, when\)/);
  });
});

describe("had to, or chose to", () => {
  const src = readSource(FILES.hadChose);
  test("holding moves a category, and so does a button for anyone who cannot hold", () => {
    expect(src).toContain("onPointerDown");
    expect(src).toContain("move to {side === \"had\" ? \"chose to\" : \"had to\"}");
  });
  test("the bar has a text alternative", () => expect(src).toContain('role="img"'));
  test("a move is confirmed in a live region", () => expect(src).toContain('role="status"'));
});

describe("year card", () => {
  const src = readSource(FILES.year);
  const css = readSource("components/paper/folds.css");
  test("the sheets are decoration; the year is read out once, in words", () => {
    expect(src).toContain('className="es-year-stage" aria-hidden="true"');
    expect(src).toContain('className="es-sr-only"');
  });
  test("plays once, January on top, and the number waits for the last sheet", () => {
    expect(src).toContain("[...months].reverse()");
    expect(src).toContain("const reveal = months.length * STAGGER + FLIP;");
    expect(css).toMatch(/es-year-flip[^;]*both/);
  });
  test("reduced motion shows the result, not the tearing", () => {
    expect(css).toMatch(/prefers-reduced-motion: reduce\)\s*\{\s*\.es-year-sheet \{ display: none; \}/);
  });
  test("the year screen only goes back to years that exist", () => {
    expect(readSource(FILES.yearScreen)).toContain("asked >= 2000 && asked <= now.getFullYear()");
  });
  test("the January slip shows once", () => expect(readSource(FILES.yearSlip)).toContain('localStorage.setItem(KEY, String(year))'));
});

describe("statement import", () => {
  const src = readSource(FILES.statement);
  test("the file is read on the phone; nothing is uploaded", () => {
    expect(src).toContain("new FileReader()");
    expect(src).not.toMatch(/authFetch\(|fetch\(/);
  });
  test("size is capped before reading", () => expect(src).toContain("if (file.size > MAX_FILE)"));
  test("rows already logged start unticked; each tick is a real checkbox", () => {
    expect(src).toContain("{ on: !r.alreadyId, category: null }");
    expect(src).toContain('role="checkbox"');
  });
});

describe("on iPad", () => {
  const css = readSource("components/paper/folds.css");
  test("first run: a wider column in portrait, question beside paper in landscape, tighter on short windows", () => {
    expect(css).toMatch(/@media \(min-width: 700px\) \{\s*\.es-fr \{/);
    expect(css).toMatch(/@media \(min-width: 1000px\) and \(orientation: landscape\) \{\s*\.es-fr \{[\s\S]*?grid-template-areas/);
    expect(css).toMatch(/max-height: 860px\) \{\s*\.es-fr \{/);
  });
  test("wishlist: on a wide screen the answer stands beside the list, outside the sliding page; smaller iPads get a sheet", () => {
    const src = readSource(FILES.wishlist);
    expect(src).toContain('const beside = tier === "wide";');
    expect(src).toContain("createPortal(");
    expect(src).toContain('className="es-inspector es-inspector-wide"');
    expect(css).toContain("body:has(.es-inspector-wide) .es-home.es-split");
  });
  test("iPad mini: a panel keeps its own scroll, the Month header wraps, You is one column", () => {
    const paper = readSource("components/paper/paper.css");
    expect(paper).toMatch(/\.es-home\.es-split \{[^}]*overflow: clip;/);
    expect(paper).toMatch(/\.es-inspector \{[\s\S]{0,700}overscroll-behavior: contain;/);
    expect(readSource("components/month/MonthScreen.tsx")).toContain('flexWrap: "wrap",');
    expect(paper).toMatch(/max-width: 1239px\) and \(orientation: landscape\) \{\s*\.es-you \{/);
  });
  test("month card: larger in portrait, words and buttons beside it in landscape", () => {
    expect(readSource("components/close/MonthCard.tsx")).toContain('className="es-close-act"');
    expect(css).toMatch(/\.es-close \{\s*max-width: 860px;\s*display: grid;/);
  });
  test("iPad Month can open a finished month's card", () => {
    expect(readSource("components/month/MonthDesk.tsx")).toContain("{!ahead && onCard && (");
    expect(readSource("components/month/MonthScreen.tsx")).toContain("onCard={monthIsClosed && ledger.budget > 0 ? () => setCard(true) : undefined}");
  });
  test("year: the month-by-month list arrives after the last sheet, never before", () => {
    const src = readSource(FILES.year);
    expect(src).toContain("{roomy && <MonthList months={months} money={money} current={isSoFar ? lastMonth : 0} delay={reveal + 0.9} />}");
    expect(src).toContain('className="es-year-list es-year-reveal"');
  });
});
