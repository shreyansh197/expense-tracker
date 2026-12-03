"use client";

import { useMemo, useState, useCallback } from "react";
import { m, useReducedMotion } from "framer-motion";
import { duration, ease } from "@/lib/motion/tokens";

/* ── Layout constants (SVG user units) ── */
const VB_W = 360;
const VB_H = 96;
const TOP_PAD = 8;
const BASE_Y = VB_H - 2;
const PLOT_H = BASE_Y - TOP_PAD;
/** Day numbers printed under the plot — the first of each calendar week. */
const AXIS_DAYS = [1, 8, 15, 22, 29];

/** Navigate days-with-spend with Left/Right arrow keys */
function useStoneKeyNav(
  stones: { day: number }[],
  activeStone: number | null,
  setActiveStone: (d: number | null) => void,
) {
  return useCallback(
    (e: React.KeyboardEvent) => {
      if (!stones.length) return;
      if (e.key === "Escape") { setActiveStone(null); return; }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      const idx = activeStone != null ? stones.findIndex((s) => s.day === activeStone) : -1;
      const next =
        e.key === "ArrowRight"
          ? stones[Math.min(idx + 1, stones.length - 1)]
          : stones[Math.max(idx - 1, 0)];
      setActiveStone(next.day);
    },
    [stones, activeStone, setActiveStone],
  );
}

interface SpendingStreamProps {
  /** 0-120 — percentage of budget used */
  budgetUsedPercent: number;
  /** Daily totals as simple numbers, one per day of month */
  dailyValues?: number[];
  /** Total days in the month */
  daysInMonth?: number;
  /** Daily budget pace (budget ÷ days) for the dashed reference line */
  dailyBudgetPace?: number;
  /** Anomaly day numbers to highlight */
  anomalyDays?: Set<number>;
  /** Monthly budget for tooltip % display */
  effectiveBudget?: number;
  /** Currency formatter */
  formatCurrency?: (n: number) => string;
  /** Month (1-12) and year being displayed — used to determine whether to show the "today" marker */
  month?: number;
  year?: number;
  className?: string;
}

/**
 * Daily spend — one bar per day of the month.
 *
 * Heights use a square-root scale so a single large bill (rent, a card payment)
 * does not flatten every other day into the baseline; the dashed pace line is
 * drawn on the same scale, so "above / below pace" always reads true. Exact
 * values live in the tooltip and the screen-reader label.
 */
export function SpendingStream({
  budgetUsedPercent,
  dailyValues = [],
  daysInMonth = 30,
  dailyBudgetPace = 0,
  anomalyDays,
  effectiveBudget = 0,
  formatCurrency,
  month,
  year,
  className,
}: SpendingStreamProps) {
  const prefersReduced = useReducedMotion();
  const clamped = Math.min(Math.max(budgetUsedPercent, 0), 120);
  const [activeStone, setActiveStone] = useState<number | null>(null);

  const fmt = useCallback(
    (n: number) => (formatCurrency ? formatCurrency(n) : `₹${n.toLocaleString()}`),
    [formatCurrency],
  );

  /* ── Today marker — only meaningful when viewing the actual current month ── */
  const today = useMemo(() => {
    const now = new Date();
    const isCurrentMonth = month === now.getMonth() + 1 && year === now.getFullYear();
    return isCurrentMonth ? now.getDate() : -1;
  }, [month, year]);

  const days = Math.max(daysInMonth, 1);
  const slotW = VB_W / days;
  const barW = Math.max(slotW * 0.58, 2.5);

  /* ── Scale: sqrt, topped out by the larger of the busiest day and the pace ── */
  const scaleMax = useMemo(
    () => Math.max(...dailyValues, dailyBudgetPace > 0 ? dailyBudgetPace : 0, 1),
    [dailyValues, dailyBudgetPace],
  );
  const heightFor = useCallback(
    (v: number) => (v > 0 ? Math.max(Math.sqrt(v / scaleMax) * PLOT_H, 3) : 0),
    [scaleMax],
  );

  const bars = useMemo(
    () =>
      Array.from({ length: days }, (_, i) => {
        const day = i + 1;
        const value = dailyValues[i] ?? 0;
        return {
          day,
          value,
          x: i * slotW + (slotW - barW) / 2,
          h: heightFor(value),
          isToday: day === today,
          isFuture: today > 0 && day > today,
          isAnomaly: anomalyDays?.has(day) ?? false,
        };
      }),
    [days, dailyValues, slotW, barW, heightFor, today, anomalyDays],
  );

  /** Days that carry spend — the keyboard-navigable set. */
  const stones = useMemo(() => bars.filter((b) => b.value > 0), [bars]);
  const handleKeyDown = useStoneKeyNav(stones, activeStone, setActiveStone);

  const paceY = dailyBudgetPace > 0 ? BASE_Y - heightFor(dailyBudgetPace) : null;
  const dailyBudget = effectiveBudget > 0 ? effectiveBudget / days : 0;
  const active = activeStone !== null ? bars.find((b) => b.day === activeStone) : undefined;

  const barFill = (b: (typeof bars)[number]) => {
    if (b.isAnomaly) return "var(--warning)";
    if (b.isToday || b.day === activeStone) return "var(--accent)";
    return "color-mix(in srgb, var(--accent) 42%, var(--surface))";
  };

  return (
    <div
      className={className}
      style={{ position: "relative" }}
      role="img"
      aria-label={`Spending stream: ${Math.round(clamped)}% of budget used${activeStone ? `. Day ${activeStone} selected` : ". Use arrow keys to explore daily spending"}`}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onBlur={() => setActiveStone(null)}
    >
      {/* Tooltip — HTML above the SVG so it is never clipped or stretched */}
      {active && (() => {
        const leftPct = ((active.x + barW / 2) / VB_W) * 100;
        const pctOfDaily = dailyBudget > 0 ? Math.round((active.value / dailyBudget) * 100) : null;
        const translateX = leftPct < 18 ? "0%" : leftPct > 82 ? "-100%" : "-50%";
        return (
          <div
            style={{
              position: "absolute",
              top: 0,
              left: `${leftPct}%`,
              transform: `translate(${translateX}, calc(-100% - 6px))`,
              zIndex: 10,
              pointerEvents: "none",
            }}
          >
            <div
              className="whitespace-nowrap rounded-ui-md px-2.5 py-1.5 text-xs"
              style={{
                background: "var(--chart-tooltip-bg)",
                border: "1px solid var(--chart-tooltip-border)",
                color: "var(--chart-tooltip-fg)",
                boxShadow: "var(--shadow-md)",
              }}
            >
              <div className="font-semibold font-numeric">
                {active.value > 0 ? fmt(active.value) : "No spend"}
                <span className="font-normal" style={{ color: "var(--text-muted)" }}> · Day {active.day}</span>
              </div>
              {pctOfDaily !== null && active.value > 0 && (
                <div
                  className="mt-0.5 text-[11px]"
                  style={{ color: pctOfDaily > 100 ? "var(--warning-text)" : "var(--text-muted)" }}
                >
                  {pctOfDaily}% of daily budget
                </div>
              )}
            </div>
          </div>
        );
      })()}

      <svg
        viewBox={`0 0 ${VB_W} ${VB_H}`}
        preserveAspectRatio="none"
        width="100%"
        height={VB_H}
        aria-hidden="true"
        style={{ display: "block", overflow: "visible" }}
        onPointerLeave={(e) => { if (e.pointerType === "mouse") setActiveStone(null); }}
      >
        {/* Baseline */}
        <line
          x1={0}
          x2={VB_W}
          y1={BASE_Y + 1.5}
          y2={BASE_Y + 1.5}
          stroke="var(--border)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />

        {/* Daily pace reference */}
        {paceY !== null && (
          <line
            x1={0}
            x2={VB_W}
            y1={paceY}
            y2={paceY}
            stroke="var(--text-tertiary)"
            strokeWidth={1}
            strokeDasharray="3 4"
            vectorEffect="non-scaling-stroke"
            opacity={0.7}
          />
        )}

        {bars.map((b, i) => (
          <g key={b.day}>
            {b.value > 0 ? (
              <m.rect
                x={b.x}
                y={BASE_Y - b.h}
                width={barW}
                height={b.h}
                rx={Math.min(barW / 2, 2)}
                fill={barFill(b)}
                style={{ originX: 0.5, originY: 1 }}
                initial={prefersReduced ? false : { scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{
                  duration: duration.emphasis,
                  ease: ease.settle,
                  delay: prefersReduced ? 0 : Math.min(i * 0.008, 0.24),
                }}
              />
            ) : (
              /* No spend: a tick on the baseline — quieter for days still to come */
              <rect
                x={b.x + barW / 2 - 1}
                y={BASE_Y - 2}
                width={2}
                height={2}
                rx={1}
                fill={b.isToday ? "var(--accent)" : "var(--border-strong)"}
                opacity={b.isFuture ? 0.5 : 1}
              />
            )}
            {/* Full-height hit area: a thin bar is not a fair touch target */}
            <rect
              x={i * slotW}
              y={0}
              width={slotW}
              height={VB_H}
              fill="transparent"
              onPointerEnter={(e) => { if (e.pointerType === "mouse") setActiveStone(b.day); }}
              onClick={() => setActiveStone((d) => (d === b.day ? null : b.day))}
            />
          </g>
        ))}
      </svg>

      {/* Day axis — HTML so the type never stretches with the plot */}
      <div className="relative mt-1.5 h-3.5" aria-hidden="true">
        {AXIS_DAYS.filter((d) => d <= days).map((d) => (
          <span
            key={d}
            className="absolute top-0 -translate-x-1/2 text-[10px] leading-none font-numeric"
            style={{
              left: `${(((d - 1) * slotW + slotW / 2) / VB_W) * 100}%`,
              color: d === today ? "var(--accent)" : "var(--text-tertiary)",
              fontWeight: d === today ? 600 : 400,
            }}
          >
            {d}
          </span>
        ))}
        {today > 0 && !AXIS_DAYS.includes(today) && (
          <span
            className="absolute top-0 -translate-x-1/2 text-[10px] font-semibold leading-none font-numeric"
            style={{
              left: `${(((today - 1) * slotW + slotW / 2) / VB_W) * 100}%`,
              color: "var(--accent)",
              background: "var(--surface)",
              padding: "0 3px",
            }}
          >
            {today}
          </span>
        )}
      </div>
    </div>
  );
}
