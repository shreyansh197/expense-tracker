"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { subMoney, sumMoney } from "@/lib/money";
import type { MonthLedger } from "./useMonthLedger";

interface MonthSpineProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
}

const BAR_H = 56;
const MIN_SEG = 2;

/**
 * The month as one object.
 *
 * The bar's width is the budget, so how much is gone is the share of it
 * that is filled. But the filled part is not one block: it is sliced by day,
 * in order, each slice as wide as that day cost. So the same picture carries
 * how much has gone AND how it accumulated — a wide slice is a heavy day.
 * Then the recurring payments still due, outlined because they have not
 * happened, and whatever is left as bare paper.
 *
 * That makes a separate weekly chart unnecessary: "spend per day by week"
 * was answering a question this already answers, at lower resolution.
 *
 * Dragging across picks a day. The slices are often only a few pixels wide,
 * so the whole bar is one scrub target rather than 31 tiny ones — the
 * nearest day wins. Nothing is only available this way: the figures below
 * are text, and every day is listed in All entries.
 */
export function MonthSpine({ ledger, formatCurrency }: MonthSpineProps) {
  const { spine, forecast } = ledger;
  const [showPct, setShowPct] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const barRef = useRef<HTMLDivElement>(null);

  const days = useMemo(() => {
    const byDay = new Map<number, { total: number; top: string }>();
    for (let d = 1; d <= ledger.daysInMonth; d++) {
      const items = ledger.expenses.filter((e) => e.day === d && !e.deletedAt);
      if (items.length === 0) continue;
      const total = sumMoney(items.map((e) => e.amount));
      const top = items.reduce((a, b) => (b.amount > a.amount ? b : a));
      byDay.set(d, { total, top: top.category });
    }
    return [...byDay.entries()].map(([day, v]) => ({ day, ...v }));
  }, [ledger.expenses, ledger.daysInMonth]);

  const scale = Math.max(spine.budget, spine.spent + spine.committedToCome, 1);
  const pct = (v: number) => (v / scale) * 100;

  // Cumulative left edges, so a pointer position maps back to a day.
  const bounds = useMemo(() => {
    let acc = 0;
    return days.map((d) => {
      const from = acc;
      acc += pct(d.total);
      return { day: d.day, from, to: acc };
    });
  }, [days, scale]);

  const scrub = useCallback(
    (clientX: number) => {
      const el = barRef.current;
      if (!el || bounds.length === 0) return;
      const r = el.getBoundingClientRect();
      const x = ((clientX - r.left) / r.width) * 100;
      const hit = bounds.find((b) => x >= b.from && x <= b.to);
      // Past the spent portion there is no day to name.
      setPicked(hit ? hit.day : x > bounds[bounds.length - 1].to ? null : bounds[0].day);
    },
    [bounds],
  );

  const detail = picked != null ? days.find((d) => d.day === picked) : null;
  const show = (v: number) =>
    showPct && spine.budget > 0 ? `${Math.round((v / spine.budget) * 100)}%` : formatCurrency(Math.round(v));

  const stats = [
    { key: "spent", label: "spent", value: spine.spent },
    { key: "committed", label: "committed", value: spine.committedToCome },
    { key: "left", label: spine.overBy > 0 ? "over" : "left", value: spine.overBy > 0 ? spine.overBy : spine.headroom },
  ];

  return (
    <section aria-label="Budget" className="es-pad" style={{ marginTop: 20 }}>
      {/* Fixed height so picking a day never shifts the page. */}
      <div
        className="es-mono"
        style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, height: 16, fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-3)" }}
      >
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {detail ? (
            <>
              {new Date(ledger.year, ledger.month - 1, detail.day)
                .toLocaleString("en", { weekday: "short", day: "numeric" })
                .toUpperCase()}{" "}
              · {formatCurrency(detail.total)} ·{" "}
              <span style={{ color: ledger.colors[detail.top] ?? "var(--ink-3)" }}>
                {ledger.categoryName(detail.top).toUpperCase()}
              </span>
            </>
          ) : ledger.carried > 0 ? (
            `BUDGET ${formatCurrency(subMoney(spine.budget, ledger.carried))} + ${formatCurrency(ledger.carried)} CARRIED`
          ) : (
            `BUDGET ${formatCurrency(spine.budget)}`
          )}
        </span>
        {/* Name what the bare part of the bar is, so an early month with lots
            of room reads as headroom rather than an empty card. */}
        {!detail && spine.budget > 0 && (
          <span style={{ flex: "0 0 auto", color: spine.overBy > 0 ? "var(--over)" : "var(--ink-3)" }}>
            {spine.overBy > 0
              ? `${Math.round((spine.overBy / spine.budget) * 100)}% OVER`
              : `${Math.round((spine.headroom / spine.budget) * 100)}% LEFT`}
          </span>
        )}
      </div>

      <div
        data-no-month-swipe=""
        ref={barRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          scrub(e.clientX);
        }}
        onPointerMove={(e) => {
          if (e.buttons > 0) scrub(e.clientX);
        }}
        onPointerCancel={() => setPicked(null)}
        style={{
          position: "relative",
          display: "flex",
          height: BAR_H,
          marginTop: 8,
          borderRadius: 14,
          overflow: "hidden",
          background: "var(--rule-2)",
          cursor: days.length > 0 ? "ew-resize" : "default",
          touchAction: "pan-y",
        }}
      >
        {days.map((d, i) => {
          const on = picked === d.day;
          return (
            <span
              key={d.day}
              style={{
                width: `max(${MIN_SEG}px, ${pct(d.total)}%)`,
                // Each day takes the colour of what it mostly went on, so
                // the bar is also a record of where. Colouring by over/under
                // the daily share instead made an over-budget month one
                // unreadable wash of red, and said nothing the figures below
                // do not already say.
                background: ledger.colors[d.top] ?? "var(--ink)",
                // A hairline of paper between days, so the month's rhythm
                // is visible inside the fill rather than one flat block.
                boxShadow: i === 0 ? "none" : "inset 1px 0 0 var(--paper)",
                opacity: picked == null || on ? 1 : 0.42,
                transition: "opacity .18s",
                animation: "es-rule-in .7s cubic-bezier(.22,1,.36,1) backwards",
                animationDelay: `${Math.min(0.5, i * 0.03).toFixed(2)}s`,
                transformOrigin: "left center",
              }}
            />
          );
        })}

        {spine.committedToCome > 0 && (
          <span
            style={{
              width: `${pct(spine.committedToCome)}%`,
              boxSizing: "border-box",
              border: "1.5px dashed var(--ink)",
              borderLeft: "none",
              opacity: picked == null ? 1 : 0.42,
              transition: "opacity .18s",
            }}
          />
        )}

        {spine.overBy > 0 && (
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              left: `${pct(spine.budget)}%`,
              top: 0,
              bottom: 0,
              right: 0,
              background: "var(--over)",
              opacity: 0.2,
            }}
          />
        )}
      </div>

      <button
        type="button"
        className="es-btn"
        onClick={() => {
          setPicked(null);
          setShowPct((v) => !v);
        }}
        // No aria-label: it would replace the button's text, and the figures
        // inside (spent, committed, left) would never be read. The visible text
        // is the name; the action is appended for screen readers.
        style={{ display: "flex", flexWrap: "wrap", columnGap: 18, rowGap: 6, marginTop: 12, width: "100%" }}
      >
        {stats.map((s, i) => (
          <span key={s.key} style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start", minWidth: 0 }}>
            <span
              className="es-mono"
              style={{
                fontSize: 11,
                letterSpacing: "1.2px",
                color: s.key === "left" && spine.overBy > 0 ? "var(--over)" : "var(--ink-4)",
              }}
            >
              {s.label.toUpperCase()}
            </span>
            <span
              className="es-mono"
              style={{
                // "Left" is the figure people act on, so it leads; "committed"
                // is context, so it sits back. "Spent" stays the baseline.
                fontSize: s.key === "left" ? 19 : 15,
                fontWeight: s.key === "left" ? 700 : 600,
                color: s.key === "left" && spine.overBy > 0 ? "var(--over)" : "var(--ink)",
                opacity: i === 1 ? 0.6 : 1,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {show(s.value)}
            </span>
          </span>
        ))}
        <span className="es-sr-only">{showPct ? ". Show amounts" : ". Show percentages"}</span>
      </button>

      {forecast.remainingDays > 0 && (
        <p style={{ margin: "16px 0 0", fontSize: 16, lineHeight: 1.45, color: "var(--ink-2)" }}>
          That leaves{" "}
          <strong style={{ color: spine.freePerDay < 0 ? "var(--over)" : "var(--ink)" }}>
            {formatCurrency(Math.floor(spine.freePerDay))} a day
          </strong>{" "}
          for the next {forecast.spendDays} days
          {forecast.dailyRate > 0 && <>, against {formatCurrency(Math.round(forecast.dailyRate))} a day so far</>}.
        </p>
      )}
    </section>
  );
}
