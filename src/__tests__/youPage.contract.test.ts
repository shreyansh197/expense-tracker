/// <reference types="jest" />
import { readSource } from "./helpers/contractAssertions";

describe("the You page", () => {
  const you = readSource("components/you/YouScreen.tsx");
  const css = readSource("components/paper/paper.css");

  test("it is rows, not prose, and no perforation", () => {
    // The old screen was fourteen sections across four zones, with a
    // search field and jump chips that only existed because there were
    // fourteen sections.
    expect(you).toContain("es-srow");
    expect(you).toContain("es-grp");
    // A scalloped top means something torn off the roll. On this page
    // that is one thing only: the member card at the top.
    expect(you.split("es-perf").length - 1).toBe(1);
    const set = css.slice(css.indexOf(".es-set {"), css.indexOf(".es-srow {"));
    expect(set).toContain("border-radius: 7px");
  });

  test("money is first and the account is last", () => {
    // The top of a long scroll is the hardest place to reach on a phone,
    // and the account block is the least-changed thing on the page.
    // Account is written once (const account) and placed per layout: on a
    // phone, where `{tier === "phone" && account}` sits, last before Sign out.
    const order = ["Money", "Work", "The app", "Your data"].map((g) =>
      you.indexOf(`label="${g}"`) >= 0 ? you.indexOf(`label="${g}"`) : you.indexOf(`>${g}<`),
    );
    order.push(you.indexOf('es-you-acct-end'));
    expect(you.indexOf('es-you-acct-end')).toBeLessThan(you.indexOf('"Sign out"'));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  test("delete is out of the card", () => {
    // It was one mis-tap from Take a copy, in the same weight with the
    // same arrow.
    const card = you.indexOf("Bring in a CSV");
    const del = you.indexOf("Delete everything");
    expect(del).toBeGreaterThan(card);
    expect(you.slice(card, del)).toContain("</div>");
    expect(you).toContain("There is no\n              undo.");
  });

  test("the marks and the stamp are earned", () => {
    // Four days in, "keeping it since 2024" on an account less than a
    // week old is worth less than no stamp at all.
    expect(you).toContain("you.monthsKept >= 2");
    expect(you).toContain("{earned &&");
    // One stamp a month on the member card: ink under, red over, dashed
    // for the month still going.
    expect(you).toContain("you.marks.slice(-9).map");
    expect(you).toContain('data-state={now ? "going" : m.over ? "over" : "under"}');
  });

  test("the stamp is a stamp and not a mascot", () => {
    const stamp = readSource("components/paper/Stamp.tsx");
    expect(stamp).toContain("no face");
    expect(css).toContain("@keyframes es-thump");
    // Down hard, then settle — ink hitting paper, not a bounce.
    expect(css).toContain("cubic-bezier(0.3, 1.5, 0.5, 1)");
    expect(css).toContain(".es-stamp-round");
  });

  test("the page column survives a phone", () => {
    // `margin: 0 auto` on a column flex item turns off the stretch that
    // sizes it to the screen: it takes its max-content width instead,
    // which was 430 on a 390 phone and clipped by the shell.
    for (const f of ["components/you/YouScreen.tsx", "components/you/SubScreen.tsx"]) {
      const src = readSource(f);
      expect(src).toContain('width: "100%"');
      // 430 on a phone; the iPad widths widen it through --es-col.
      expect(src).toContain('maxWidth: "var(--es-col, 430px)"');
      expect(src).toContain('boxSizing: "border-box"');
    }
  });

  test("the plus opens the form here, it does not go fetch Home", () => {
    // Sending the user to Home to press a second plus throws away where
    // they were to do something that did not need them to leave.
    const quick = readSource("components/home/useQuickAdd.ts");
    expect(you).toContain("useQuickAdd()");
    expect(you).toContain("<MorphExpenseForm");
    expect(you).toContain("onAdd={quick.handleAdd}");
    expect(you).not.toContain('onAdd={() => router.push("/")}');
    // Today, not whichever month the user was last looking at.
    expect(quick).toContain("day: now.getDate()");
    // And the save has to land: a form that opens and swallows the entry
    // would be worse than the navigation it replaced.
    expect(quick).toContain("ledger.addExpense(");
    expect(quick).toContain("Logged ${formatCurrency(draft.amount)}");
  });

});
