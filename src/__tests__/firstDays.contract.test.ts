/// <reference types="jest" />
/**
 * The number in its ring, the first days of Today, and the one-time
 * "number drops" page: what they say to a screen reader, how they move, and
 * what they do when asked not to.
 */
import { readSource, expectBaselineContract, stripComments } from "./helpers/contractAssertions";

const ring = readSource("components/paper/NumberRing.tsx");
const calc = readSource("components/paper/NumberCalc.tsx");
const days = readSource("components/home/FirstDays.tsx");
const drops = readSource("components/home/NumberDrops.tsx");
const paper = readSource("components/paper/paper.css");
const home = readSource("components/home/HomeScreen.tsx");
const firstRun = readSource("components/welcome/FirstRun.tsx");

describe("NumberRing", () => {
  test("baseline contract", () => expectBaselineContract(ring));
  test("is the app's own ring (MonthRing), not a second drawing of it", () => {
    expect(ring).toContain('import { MonthRing } from "./MonthRing";');
    expect(stripComments(ring)).not.toContain("<path");
  });
  test("one image with a name; what is drawn inside it is decoration", () => {
    expect(ring).toContain('role="img" aria-label={label}');
    expect(ring).toContain('className="es-numring-in" aria-hidden="true"');
  });
  test("the ring draws itself once, and sits still when motion is reduced", () => {
    expect(paper).toMatch(/\.es-numring-draw \.es-numring-solid \{[^}]*animation: es-art-draw/);
    const reduced = paper.slice(paper.indexOf("@media (prefers-reduced-motion: reduce) {\n  .es-numring-draw"));
    expect(reduced).toContain("animation: none;");
    expect(reduced).toContain("transform: scale(1);");
  });
  test("the figure scales with the ring's own width", () => {
    expect(paper).toContain("container-type: inline-size;");
    expect(paper).toContain("font-size: 18.6cqw;");
  });
});

describe("NumberCalc", () => {
  test("baseline contract", () => expectBaselineContract(calc));
  test("is one slip, used by Today (first run has no second step), with the working in a definition list", () => {
    expect(calc).toContain("<dl");
    expect(firstRun).not.toContain("<NumberCalc");
    expect(home).toContain("<NumberCalc");
  });
  test("names its first row for what it is, and can show the even-share guess for the days before today", () => {
    expect(calc).toContain("{firstLabel}");
    expect(calc).toContain("Used before today, about");
    expect(home).toContain('"Comes in each month"');
    expect(home).toContain("Before today is a guess: an even share of your month. Adding EMI, SIP and rent makes it closer.");
  });
  test("on a phone the working is a disclosure under the caption; an iPad always has it", () => {
    expect(home).toContain('<details className="es-first-phone es-first-how">');
    expect(home).toContain("How this is worked out");
    expect(paper).toContain(".es-first-how summary");
  });
});

describe("Today in its first days", () => {
  test("baseline contract", () => expectBaselineContract(days));
  test("the ring carries the number as its name; the stamp is decoration", () => {
    expect(days).toContain("a day, ${caption}`}");
    expect(days).toContain('className="es-mono es-allset-stamp" aria-hidden="true"');
  });
  test("HomeScreen asks one pure function whether to show them", () => {
    expect(home).toContain("showsFirstDays({");
    expect(home).toContain("{!firstDays && (");
  });
  test("the receipt before a spend says what it is: an example, or empty", () => {
    expect(days).toContain("EXAMPLE, NOT YOURS");
    expect(days).toContain("YOUR FIRST SPEND PRINTS HERE");
  });
  test("a stamp that thuds in, and is simply there under reduced motion", () => {
    expect(paper).toContain("animation: es-stamp-thud");
    expect(paper).toMatch(/prefers-reduced-motion: reduce\) \{\s*\.es-drop-a \{ display: none; \}[\s\S]*\.es-allset-stamp \{ transform: rotate\(-6deg\); \}/);
  });
});

describe("the number drops", () => {
  test("baseline contract", () => expectBaselineContract(drops));
  test("a dialog that takes focus, closes on Escape, and has a way out", () => {
    expect(drops).toContain('role="dialog" aria-modal="true"');
    expect(drops).toContain("go.current?.focus()");
    expect(drops).toContain('e.key === "Escape"');
    expect(drops).toContain("Back to Today");
  });
  test("plays once: Today asks the flag first, and sets it when it opens", () => {
    expect(home).toContain("readNumberDropped(user.id)");
    expect(home.indexOf("markNumberDropped(user.id)")).toBeGreaterThan(home.indexOf("readNumberDropped(user.id)"));
    expect(home.indexOf("markNumberDropped(user.id)")).toBeLessThan(home.indexOf("setDrop({"));
  });
  test("only when there is something to drop", () => {
    expect(home).toContain("if (l.committedToCome <= 0 || before <= d.after) return;");
    expect(home).toContain("if (share.committed <= 0 || before <= after) return;");
  });
  test("the 'before' is the number as it stood when the task opened, not worked out after the save", () => {
    expect(home).toContain("perDayBefore.current = ledgerRef.current.perDay;");
    expect(home).toContain("perDayBefore.current ??");
    expect(readSource("components/home/FinishSetupCard.tsx")).toContain("onRulesTaskOpen?.();");
  });
  test("in the start month the rows are every fixed cost of the month, the paid ones marked", () => {
    expect(home).toContain('"YOUR FIXED COSTS THIS MONTH"');
    expect(home).toContain('day <= l.today ? ", paid" : ""');
    expect(home).toContain("for everyday spending. The rest of ${monthLong} gets");
  });
  test("the all-set note names what comes off first and no longer says the number 'came down'", () => {
    expect(home).toContain("come off first. The rest is your number.");
    expect(home).toContain("of fixed costs comes off first. The rest is your number.");
    expect(home).not.toContain("came down from");
  });
  test("static fallback: the finished number shows, nothing slides, the old number is gone", () => {
    const i = paper.indexOf("@media (prefers-reduced-motion: reduce) {\n  .es-drop-a");
    expect(i).toBeGreaterThan(-1);
    const reduced = paper.slice(i);
    expect(reduced).toContain(".es-drop-a { display: none; }");
    expect(reduced).toContain(".es-drop-b { position: static; animation: none; opacity: 1; transform: none; }");
    expect(reduced).toContain(".es-drop-row,");
  });
  test("the screen reader gets the sum, in words, and no false promise about paid ones", () => {
    expect(drops).toContain("{sum}");
    expect(drops).toContain("{heading}");
    expect(drops).toContain("Ones already paid this month are logged on their day, so nothing is counted twice.");
    expect(drops).not.toContain("never double-counts");
    expect(drops).not.toContain("are not counted");
    expect(home).toContain("left − ${formatCurrency(l.committedToCome)} still due = ");
  });
  test("the example receipt says what a spend really does to the number", () => {
    expect(days).not.toContain("comes off today");
    expect(days).not.toContain("LEFT TODAY");
    expect(days).toContain("SPENT TODAY");
    expect(days).toContain("shares what is left over the days to come");
  });
});
