"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useAllExpenses } from "@/hooks/useAllExpenses";
import { effectiveEssentials, shareInWords, splitHadChose, toggleEssential } from "@/lib/essentials";
import type { MonthLedger } from "./useMonthLedger";
import "@/components/paper/folds.css";
import { markDiscovered } from "@/lib/discover";

const HOLD_MS = 450;

/**
 * Had to, or chose to.
 *
 * The month's spending on two sides of one rule: what the month would have
 * asked for whatever the person did, and what was theirs to decide. Then
 * the three biggest choices, by name. Neither side is judged; the point is
 * to see the size of the second.
 *
 * Holding a category moves it to the other side (and every month re-reads
 * the same way). Tapping says so, and offers a button for anyone who cannot
 * hold — VoiceOver, a mouse, a keyboard.
 */
export function HadChose({ ledger, formatCurrency }: { ledger: MonthLedger; formatCurrency: (n: number) => string }) {
  // Seen it: Today's "Things to try" ticks it off.
  useEffect(() => markDiscovered("hadchose"), []);
  const { settings, updateSettings } = useSettings();
  const all = useAllExpenses();
  const essentials = useMemo(
    () => effectiveEssentials(settings.essentialCategories, settings.recurringExpenses ?? []),
    [settings.essentialCategories, settings.recurringExpenses],
  );
  const split = useMemo(() => splitHadChose(ledger.expenses, ledger.month, ledger.year, essentials), [ledger, essentials]);
  const pm = ledger.month === 1 ? 12 : ledger.month - 1;
  const py = ledger.month === 1 ? ledger.year - 1 : ledger.year;
  const prev = useMemo(() => (all ? splitHadChose(all, pm, py, essentials) : null), [all, pm, py, essentials]);

  const [showAll, setShowAll] = useState(false);
  const [asked, setAsked] = useState<string | null>(null);
  const [moved, setMoved] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);

  if (split.total <= 0) return null;

  const money = (n: number) => formatCurrency(Math.round(n));
  const pct = (n: number) => `${((n / split.total) * 100).toFixed(2)}%`;
  const prevName = new Date(py, pm - 1, 1).toLocaleString("en", { month: "long" });
  const sentence =
    `${cap(shareInWords(split.choseShare))} of the month was yours to decide.` +
    (prev && prev.total > 0 ? ` In ${prevName} it was ${shareInWords(prev.choseShare)}.` : "");

  const move = (category: string) => {
    const next = toggleEssential(essentials, category);
    void updateSettings({ essentialCategories: next });
    const to = next.includes(category) ? "had to" : "chose to";
    setMoved(`${ledger.categoryName(category)} moved to ${to}.`);
    setAsked(null);
  };

  const press = (category: string) => ({
    onPointerDown: () => {
      held.current = false;
      timer.current = setTimeout(() => {
        held.current = true;
        if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(12);
        move(category);
      }, HOLD_MS);
    },
    onPointerUp: () => timer.current && clearTimeout(timer.current),
    onPointerLeave: () => timer.current && clearTimeout(timer.current),
    onPointerCancel: () => timer.current && clearTimeout(timer.current),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => {
      if (held.current) return;
      setMoved(null);
      setAsked((a) => (a === category ? null : category));
    },
  });

  const row = (category: string, total: number, side: "had" | "chose") => (
    <div key={category} style={{ borderBottom: "1px dashed var(--rule-2)" }}>
      <button
        type="button"
        className="es-btn es-press"
        aria-expanded={asked === category}
        aria-label={`${ledger.categoryName(category)}, ${money(total)}, ${side === "had" ? "had to" : "chose to"}`}
        {...press(category)}
        style={{ display: "flex", width: "100%", alignItems: "baseline", justifyContent: "space-between", gap: 12, padding: "11px 0", touchAction: "manipulation", WebkitUserSelect: "none", userSelect: "none" }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 14.5, fontWeight: 600 }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: ledger.colors[category] ?? "var(--ink)" }} />
          {ledger.categoryName(category)}
        </span>
        <span className="es-mono" style={{ fontSize: 13.5 }}>{money(total)}</span>
      </button>
      {asked === category && (
        <p style={{ margin: "-4px 0 10px 17px", fontSize: 12.5, color: "var(--ink-3)", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          Hold it to move it, or
          <button type="button" className="es-btn" onClick={() => move(category)} style={{ fontWeight: 650, color: "var(--ink)", textDecoration: "underline", textUnderlineOffset: 3, minHeight: 32 }}>
            move to {side === "had" ? "chose to" : "had to"}
          </button>
        </p>
      )}
    </div>
  );

  return (
    <section aria-label="Had to, or chose to" className="es-pad" style={{ marginTop: 26 }}>
      <div className="es-tear-top" />
      <div style={{ background: "var(--card)", padding: "8px 16px 14px" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
          <span style={{ fontSize: 17, fontWeight: 650 }}>Had to, or chose to</span>
          <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
            {money(split.total)} SPENT
          </span>
        </div>

        <div
          role="img"
          aria-label={`Had to ${money(split.hadTo)}, chose to ${money(split.choseTo)}`}
          style={{ marginTop: 12, height: 16, borderRadius: 3, overflow: "hidden", display: "flex", boxShadow: "inset 0 0 0 1px var(--rule)" }}
        >
          <span style={{ width: pct(split.hadTo), background: "var(--ink-2)", transition: "width .4s" }} />
          <span style={{ width: pct(split.choseTo), background: "var(--over)", transition: "width .4s" }} />
        </div>
        <div className="es-mono" style={{ display: "flex", justifyContent: "space-between", marginTop: 7, fontSize: 11 }}>
          <span style={{ color: "var(--ink-2)" }}>HAD TO {money(split.hadTo)}</span>
          <span style={{ color: "var(--over)" }}>CHOSE TO {money(split.choseTo)}</span>
        </div>

        <p style={{ margin: "14px 0 6px", fontSize: 14.5, lineHeight: 1.45 }}>{sentence}</p>

        {(showAll ? split.chose : split.chose.slice(0, 3)).map((c) => row(c.category, c.total, "chose"))}
        {showAll && split.had.length > 0 && (
          <>
            <p className="es-mono" style={{ margin: "16px 0 0", fontSize: 11, color: "var(--ink-3)" }}>
              HAD TO
            </p>
            {split.had.map((c) => row(c.category, c.total, "had"))}
          </>
        )}

        <button
          type="button"
          className="es-btn"
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          style={{ marginTop: 10, fontSize: 13, fontWeight: 650, minHeight: 36 }}
        >
          {showAll ? "Show less" : "Every category, both sides"}
        </button>
        <p role="status" style={{ margin: "4px 0 0", fontSize: 12.5, color: moved ? "var(--ink-2)" : "var(--ink-3)" }}>
          {moved ?? "Hold any category to move it between the two. No category is wrong to enjoy."}
        </p>
      </div>
      <div className="es-tear-bottom" />
    </section>
  );
}

function cap(s: string): string {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}
