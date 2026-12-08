"use client";

import { useMemo } from "react";
import { m, useReducedMotion } from "framer-motion";
import { useUIStore } from "@/stores/uiStore";
import type { CategoryTotal, CategoryMeta } from "@/types";

/*
  Home, v2. Two questions, answered in one glance:
  where did the money go (the ring and the short list), and what can I spend today (one line).
  The cumulative chart, averages, recurring and streak moved to Analytics, behind "Details".
  Same props as before, so callers do not change.
*/

interface MonthSummaryHeroProps {
  monthlyTotal: number;
  remaining: number;
  budgetUsedPercent: number;
  effectiveBudget: number;
  daysRemaining: number;
  avgDaily: number;
  paceToStayUnder: number;
  categoryTotals: CategoryTotal[];
  categories: CategoryMeta[];
  topCategory: { slug: string; label: string; emoji: string; total: number } | null;
  streak: number;
  recurringCount: number;
  recurringTotal: number;
  formatCurrency: (n: number) => string;
  onCategoryClick: (slug: string) => void;
  userName?: string;
  todayTotal: number;
  yesterdayExpense?: { amount: number; category: string; remark: string; label: string } | null;
  dailyValues: number[];
  daysInMonth: number;
  anomalyDays: Set<number>;
  monthName: string;
  month?: number;
  year?: number;
  onBudgetEdit?: (val: number) => void;
  compact?: boolean;
}

const SIZE = 200;
const R = 80;
const STROKE = 16;
const C = 2 * Math.PI * R;
const GAP = 3;
const NUM: React.CSSProperties = { fontVariantNumeric: "tabular-nums" };

export function MonthSummaryHero({
  monthlyTotal,
  remaining,
  budgetUsedPercent,
  effectiveBudget,
  daysRemaining,
  categoryTotals,
  categories,
  formatCurrency,
  onCategoryClick,
  todayTotal,
  yesterdayExpense,
  daysInMonth,
  monthName,
  compact = false,
}: MonthSummaryHeroProps) {
  const reduced = useReducedMotion();
  const fmt = (n: number) => formatCurrency(Math.round(n));
  const hasBudget = effectiveBudget > 0;
  const over = hasBudget && remaining < 0;
  const elapsed = Math.min(Math.max(daysInMonth - daysRemaining, 0), daysInMonth);
  const used = hasBudget ? Math.min(Math.max(budgetUsedPercent / 100, 0), 1) : 0;
  const paceAt = daysInMonth > 0 ? elapsed / daysInMonth : 0;
  const fill = over ? "var(--danger)" : "var(--accent)";

  /* top five categories, the rest folded into Other */
  const segments = useMemo(() => {
    const meta = Object.fromEntries(categories.map((c) => [c.id, c]));
    const rows = categoryTotals.filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
    const sum = rows.reduce((s, c) => s + c.total, 0);
    if (sum <= 0) return [];
    const top = rows.slice(0, 5).map((c) => ({
      slug: c.category as string,
      label: meta[c.category]?.label ?? c.category,
      color: meta[c.category]?.color ?? "var(--accent)",
      total: c.total,
      frac: c.total / sum,
    }));
    const rest = rows.slice(5).reduce((s, c) => s + c.total, 0);
    return rest > 0
      ? [...top, { slug: "", label: "Other", color: "var(--border-strong)", total: rest, frac: rest / sum }]
      : top;
  }, [categoryTotals, categories]);

  const arcs = useMemo(() => {
    let acc = 0;
    return segments.map((s) => {
      const len = Math.max(s.frac * C - GAP, 0.5);
      const start = acc * C;
      acc += s.frac;
      return { ...s, len, start };
    });
  }, [segments]);

  /* ── Compact sticky bar ── */
  if (compact) {
    return (
      <div
        className="sticky top-0 z-[var(--z-sticky)]"
        style={{ background: "var(--background)", borderBottom: "1px solid var(--border)" }}
      >
        <div className="flex h-12 items-center justify-between px-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="text-base font-medium" style={{ color: "var(--text-primary)", ...NUM }}>
              {fmt(monthlyTotal)}
            </span>
            {hasBudget && (
              <div className="h-1 w-16 overflow-hidden rounded-full" style={{ background: "var(--surface-secondary)" }}>
                <div
                  className="h-full w-full origin-left rounded-full transition-transform duration-300"
                  style={{ background: fill, transform: `scaleX(${used})`, transitionTimingFunction: "var(--ease)" }}
                />
              </div>
            )}
          </div>
          {hasBudget && daysRemaining > 0 && (
            <span className="text-xs" style={{ color: "var(--text-muted)", ...NUM }}>
              {daysRemaining}d left
            </span>
          )}
        </div>
      </div>
    );
  }

  /* ── the one line about today ── */
  let figure: number | null = null;
  let tail = "";
  let sub = "";
  if (hasBudget) {
    if (over) {
      figure = Math.abs(remaining);
      tail = "over budget";
      sub = `${fmt(effectiveBudget)} budget`;
    } else if (daysRemaining > 0) {
      figure = remaining / daysRemaining;
      tail = "left per day";
      sub = `${fmt(remaining)} left of ${fmt(effectiveBudget)} · ${daysRemaining} ${daysRemaining === 1 ? "day" : "days"} to go`;
    } else {
      figure = remaining;
      tail = "left this month";
      sub = `of ${fmt(effectiveBudget)}`;
    }
  }

  const centerText = fmt(monthlyTotal);
  const centerSize = centerText.length > 8 ? 22 : 28;

  return (
    <m.section
      className="px-1 pb-2 pt-2"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
      aria-label={`${monthName} spending`}
    >
      {/* ring: where it went */}
      <div className="relative mx-auto" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden="true">
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="var(--surface-secondary)" strokeWidth={STROKE} />
          {arcs.map((a) => (
            <circle
              key={a.slug || "other"}
              cx={SIZE / 2}
              cy={SIZE / 2}
              r={R}
              fill="none"
              stroke={a.color}
              strokeWidth={STROKE}
              strokeDasharray={`${a.len} ${C - a.len}`}
              strokeDashoffset={-a.start}
              transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span
            className="font-medium leading-none"
            style={{ fontSize: centerSize, color: "var(--text-primary)", letterSpacing: "-0.02em", ...NUM }}
          >
            {centerText}
          </span>
          <span className="mt-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
            spent in {monthName}
          </span>
        </div>
      </div>

      {/* what can I spend today */}
      {figure !== null && (
        <div className="mt-6 text-center">
          <p className="leading-none" style={{ ...NUM }}>
            <span
              className="text-[28px] font-medium"
              style={{ color: over ? "var(--danger-text)" : "var(--text-primary)", letterSpacing: "-0.02em" }}
            >
              {fmt(figure)}
            </span>{" "}
            <span className="text-sm" style={{ color: "var(--text-secondary)" }}>
              {tail}
            </span>
          </p>
          <p className="mt-2 text-sm" style={{ color: "var(--text-muted)", ...NUM }}>
            {sub}
          </p>
          <div
            className="relative mt-4 h-1 w-full rounded-full"
            style={{ background: "var(--surface-secondary)" }}
            role="progressbar"
            aria-valuenow={Math.round(used * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${Math.round(budgetUsedPercent)}% of budget used`}
          >
            <div
              className="h-full w-full origin-left rounded-full transition-transform duration-300"
              style={{ background: fill, transform: `scaleX(${used})`, transitionTimingFunction: "var(--ease)" }}
            />
            <span
              className="absolute -top-1 h-3 w-px"
              style={{ left: `${paceAt * 100}%`, background: "var(--text-muted)" }}
              aria-hidden="true"
            />
          </div>
        </div>
      )}

      {/* the short list */}
      {segments.length > 0 ? (
        <ul className="mt-6" style={{ borderTop: "1px solid var(--border)" }}>
          {arcs.map((a) => {
            const pct = a.frac * 100;
            const row = (
              <>
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: a.color }} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-left text-[15px]" style={{ color: "var(--text-primary)" }}>
                  {a.label}
                </span>
                <span className="text-[15px]" style={{ color: "var(--text-primary)", ...NUM }}>
                  {fmt(a.total)}
                </span>
                <span className="w-10 text-right text-sm" style={{ color: "var(--text-muted)", ...NUM }}>
                  {pct < 0.5 ? "<1%" : `${Math.round(pct)}%`}
                </span>
              </>
            );
            return (
              <li key={a.slug || "other"} style={{ borderBottom: "1px solid var(--border)" }}>
                {a.slug ? (
                  <button
                    onClick={() => onCategoryClick(a.slug)}
                    className="flex min-h-11 w-full items-center gap-3 px-1 py-2"
                  >
                    {row}
                  </button>
                ) : (
                  <div className="flex min-h-11 items-center gap-3 px-1 py-2">{row}</div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-6 text-center text-sm" style={{ color: "var(--text-muted)" }}>
          Nothing spent yet. Tap + to add your first expense.
        </p>
      )}

      {/* one-tap repeat */}
      {todayTotal === 0 && yesterdayExpense && (
        <button
          onClick={() =>
            useUIStore.getState().openAddForm({
              amount: yesterdayExpense.amount,
              category: yesterdayExpense.category,
              remark: yesterdayExpense.remark,
            })
          }
          className="mt-4 flex min-h-11 w-full items-center justify-center rounded-[10px] px-3 text-sm"
          style={{
            background: "var(--surface-secondary)",
            color: "var(--text-primary)",
            border: "1px solid var(--border)",
          }}
        >
          Repeat yesterday: {yesterdayExpense.label}
        </button>
      )}
    </m.section>
  );
}
