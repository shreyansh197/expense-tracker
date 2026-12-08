"use client";

import { useEffect, useMemo, useState } from "react";
import { getDotSize } from "@/lib/dayLedger";
import type { HomeLedger } from "./useHomeLedger";

interface BubbleCalendarProps {
  ledger: HomeLedger;
  selected: number;
  onSelect: (day: number) => void;
  formatCurrency: (n: number) => string;
}

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"];

/*
  Dot sizing. The floor is not 0-ish on purpose: the day's number sits in the
  middle of the cell, so any dot smaller than the numeral would cross it and
  leave grey digits on a black circle. Starting at 20px means every dot that
  exists is big enough to hold its number in white, and the square-root scale
  still separates a ₹100 day from a ₹14,000 one. Dashed rings follow the same
  rule so a ₹119 subscription doesn't draw a line through "14".
*/
const DOT_MIN = 20;
const DOT_MAX = 38;
const RING_MIN = 22;

/**
 * The month as 31 dots.
 *
 * One cell per day. The dot's size is the day's spend on a square-root
 * scale, so a ₹14,000 day reads as bigger than a ₹400 one without swallowing
 * the grid. Black means the day came in under the even daily share, red
 * means over. A dashed ring is a recurring payment still to come, sized the
 * same way — so the shape of the rest of the month is visible before it
 * happens. That is the whole legend, and it is printed under the grid.
 */
export function BubbleCalendar({ ledger, selected, onSelect, formatCurrency }: BubbleCalendarProps) {
  const { daysInMonth, today, month, year, summaries, dailyShare } = ledger;

  // Dots grow in on first paint, staggered down the month.
  const [grown, setGrown] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setGrown(true), 60);
    return () => clearTimeout(t);
  }, []);

  // Which column day 1 falls in, with Monday first.
  const lead = useMemo(() => (new Date(year, month - 1, 1).getDay() + 6) % 7, [month, year]);

  const monthLabel = useMemo(
    () => new Date(year, month - 1, 1).toLocaleString("en", { month: "long" }),
    [month, year],
  );

  return (
    <section aria-label={`${monthLabel} by day`} className="es-pad" style={{ marginTop: 18 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(7, minmax(0, 1fr))",
          gap: 4,
          marginBottom: 4,
        }}
      >
        {WEEKDAYS.map((w, i) => (
          <span
            key={i}
            className="es-mono"
            style={{ textAlign: "center", fontSize: 10, color: "var(--ink-4)" }}
          >
            {w}
          </span>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 4 }}>
        {Array.from({ length: lead }, (_, i) => <span key={`lead-${i}`} aria-hidden="true" />)}

        {summaries.map((s) => {
          const day = s.day;
          const planned = day > today ? ledger.plannedTotalFor(day) : 0;
          const spent = s.total;
          const hasSpend = day <= today && spent > 0;
          const size = hasSpend && grown ? getDotSize(spent, DOT_MIN, DOT_MAX) : 0;
          const ring = planned > 0 && grown ? getDotSize(planned, RING_MIN, DOT_MAX) : 0;
          const isSelected = selected === day;
          const isToday = day === today;
          const tappable = day <= today || planned > 0;

          const label =
            day <= today
              ? `${day} ${monthLabel}, ${formatCurrency(spent)} spent`
              : planned > 0
                ? `${day} ${monthLabel}, ${formatCurrency(planned)} recurring due`
                : `${day} ${monthLabel}`;

          // Every dot that exists can hold its number, so a spending day
          // always reads white-on-dot and a quiet day reads ink-on-paper.
          const inDot = hasSpend && grown;

          return (
            <button
              key={day}
              type="button"
              className="es-btn es-day"
              disabled={!tappable}
              onClick={() => tappable && onSelect(day)}
              aria-label={label}
              aria-pressed={isSelected}
              style={{
                position: "relative",
                height: 42,
                borderRadius: 12,
                display: "grid",
                placeItems: "center",
                background: isSelected ? "var(--card)" : "transparent",
                boxShadow: isSelected
                  ? "inset 0 0 0 1.5px var(--ink)"
                  : isToday
                    ? "inset 0 0 0 1.5px var(--hair)"
                    : "none",
              }}
            >
              <span
                style={{
                  width: size,
                  height: size,
                  borderRadius: "50%",
                  background: s.over ? "var(--over)" : "var(--ink)",
                  transition:
                    "width .55s cubic-bezier(.3,1.5,.45,1), height .55s cubic-bezier(.3,1.5,.45,1), background .3s",
                  animation: "es-bubble-in .6s cubic-bezier(.3,1.5,.45,1) backwards",
                  animationDelay: `${(0.1 + day * 0.03).toFixed(3)}s`,
                }}
              />
              {ring > 0 && (
                <span
                  style={{
                    position: "absolute",
                    width: ring,
                    height: ring,
                    borderRadius: "50%",
                    boxSizing: "border-box",
                    border: "1.5px dashed var(--ink)",
                    animation: "es-bubble-in .6s cubic-bezier(.3,1.5,.45,1) backwards",
                    animationDelay: `${(0.1 + day * 0.03).toFixed(3)}s`,
                  }}
                />
              )}
              <span
                style={{
                  position: "absolute",
                  fontSize: inDot ? 10 : 11,
                  fontWeight: inDot ? 600 : 500,
                  color: inDot
                    ? "var(--card)"
                    : !tappable
                      ? "var(--ink-5)"
                      : "var(--ink-3)",
                }}
              >
                {day}
              </span>
            </button>
          );
        })}
      </div>

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "6px 14px",
          marginTop: 10,
          fontSize: 12,
          color: "var(--ink-3)",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--ink)" }} />
          Under {formatCurrency(Math.round(dailyShare))}
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: "var(--over)" }} />
          Over
        </span>
        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              width: 9,
              height: 9,
              borderRadius: "50%",
              boxSizing: "border-box",
              border: "1.5px dashed var(--ink)",
            }}
          />
          Recurring, coming up
        </span>
      </div>
    </section>
  );
}
