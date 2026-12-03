"use client";

import { useMemo, useState, useRef } from "react";
import { m, AnimatePresence } from "framer-motion";
import { Coffee, Pencil, Check, X } from "lucide-react";
import { SpendingStream } from "@/components/dashboard/SpendingStream";
import { useUIStore } from "@/stores/uiStore";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { duration, ease } from "@/lib/motion/tokens";
import type { CategoryTotal, CategoryMeta } from "@/types";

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
  achievementLabel?: string;
  // SpendingStream props
  dailyValues: number[];
  daysInMonth: number;
  anomalyDays: Set<number>;
  monthName: string;
  /** Numeric month (1-12) and year being displayed — passed to SpendingStream for the today marker */
  month: number;
  year: number;
  /** When true, renders a compact sticky bar instead of full hero */
  compact?: boolean;
  /** Called when user edits the budget/salary inline */
  onBudgetEdit?: (newBudget: number) => void;
}

/** Meter colour follows budget health: calm → caution → over. */
function meterColor(budgetUsedPercent: number): string {
  if (budgetUsedPercent > 100) return "var(--danger)";
  if (budgetUsedPercent > 80) return "var(--warning)";
  return "var(--accent)";
}

export function MonthSummaryHero({
  monthlyTotal,
  remaining,
  budgetUsedPercent,
  effectiveBudget,
  daysRemaining,
  avgDaily,
  paceToStayUnder,
  formatCurrency,
  userName,
  todayTotal,
  yesterdayExpense,
  dailyValues,
  daysInMonth,
  anomalyDays,
  monthName,
  month,
  year,
  compact = false,
  onBudgetEdit,
}: MonthSummaryHeroProps) {
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    if (h < 5) return "Working late";
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    if (h < 21) return "Good evening";
    return "Good night";
  }, []);

  const [editingBudget, setEditingBudget] = useState(false);
  const [budgetInput, setBudgetInput] = useState("");
  const budgetInputRef = useRef<HTMLInputElement>(null);

  const handleBudgetEditStart = () => {
    setBudgetInput(effectiveBudget > 0 ? String(effectiveBudget) : "");
    setEditingBudget(true);
    setTimeout(() => budgetInputRef.current?.focus(), 40);
  };

  const handleBudgetSave = () => {
    const val = parseFloat(budgetInput);
    if (!isNaN(val) && val > 0) onBudgetEdit?.(val);
    setEditingBudget(false);
  };

  const fill = Math.min(Math.max(budgetUsedPercent, 0), 100) / 100;
  const usedPct = Math.round(budgetUsedPercent);

  // ─── Compact bar (pinned + revealed by StickyReveal) ───
  // Full-bleed and opaque in the page colour, so it reads as the page header
  // continuing rather than a panel floating over the content.
  if (compact) {
    return (
      <div
        className="-mx-4 border-b px-4 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
        style={{ background: "var(--page-bg)", borderColor: "var(--border)" }}
      >
        <div className="flex h-12 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <AnimatedNumber
              value={monthlyTotal}
              format={formatCurrency}
              duration={350}
              className="font-numeric text-base font-semibold leading-none"
              style={{ color: "var(--text-primary)" }}
            />
            {effectiveBudget > 0 && (
              <div className="flex items-center gap-2">
                <div className="meter-track h-1.5 w-16" style={{ background: "var(--surface-hover)" }}>
                  <div
                    className="meter-fill rounded-full"
                    style={{ "--fill": fill, background: meterColor(budgetUsedPercent) } as React.CSSProperties}
                  />
                </div>
                <span className="font-numeric text-xs" style={{ color: "var(--text-muted)" }}>
                  {usedPct}%
                </span>
              </div>
            )}
          </div>
          {daysRemaining > 0 && effectiveBudget > 0 && (
            <span className="shrink-0 text-xs" style={{ color: "var(--text-muted)" }}>
              {daysRemaining}d left
            </span>
          )}
        </div>
      </div>
    );
  }

  // ─── Full hero ────────────────────────────────────────────

  return (
    <m.div
      className="card-terrain p-5 sm:p-6"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: duration.emphasis, ease: ease.out }}
    >
      {/* Greeting */}
      {userName && (
        <p className="text-[0.8125rem]" style={{ color: "var(--text-muted)" }}>
          {greeting}, {userName.split(" ")[0]}
        </p>
      )}

      {/* Hero amount — the one number this screen exists for */}
      <m.p
        layoutId="monthly-total"
        className="text-hero-amount mt-2"
        style={{ color: "var(--text-primary)" }}
      >
        <AnimatedNumber value={monthlyTotal} format={formatCurrency} duration={500} />
      </m.p>

      <p className="mt-2.5 text-sm" style={{ color: remaining < 0 ? "var(--danger-text)" : "var(--text-secondary)", fontWeight: remaining < 0 ? 600 : undefined }}>
        {effectiveBudget > 0
          ? remaining >= 0
            ? `${formatCurrency(remaining)} left`
            : `${formatCurrency(Math.abs(remaining))} past budget`
          : `spent in ${monthName}`}
        {daysRemaining > 0 && effectiveBudget > 0 && (
          <span style={{ color: "var(--text-muted)", fontWeight: 400 }}> · {daysRemaining} {daysRemaining === 1 ? "day" : "days"} to go</span>
        )}
      </p>

      {/* Budget meter */}
      {(effectiveBudget > 0 || onBudgetEdit) && (
        <div className="mt-5">
          <div className="mb-2 flex min-h-6 items-center justify-between gap-3">
            {onBudgetEdit ? (
              <AnimatePresence mode="wait" initial={false}>
                {editingBudget ? (
                  <m.div
                    key="edit"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: duration.fast }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      ref={budgetInputRef}
                      type="number"
                      value={budgetInput}
                      onChange={(e) => setBudgetInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter") handleBudgetSave(); if (e.key === "Escape") setEditingBudget(false); }}
                      className="h-9 w-32 rounded-ui-md px-2.5 font-numeric outline-none focus:ring-2 focus:ring-accent/40"
                      style={{ background: "var(--surface-secondary)", border: "1px solid var(--border)", color: "var(--text-primary)" }}
                      placeholder="Monthly budget"
                      aria-label="Set monthly budget"
                    />
                    <button onClick={handleBudgetSave} className="flex h-9 w-9 items-center justify-center rounded-ui-md" style={{ background: "var(--accent)", color: "var(--on-accent)" }} aria-label="Save budget"><Check size={16} aria-hidden="true" /></button>
                    <button onClick={() => setEditingBudget(false)} className="flex h-9 w-9 items-center justify-center rounded-ui-md" style={{ background: "var(--surface-secondary)", color: "var(--text-secondary)" }} aria-label="Cancel"><X size={16} aria-hidden="true" /></button>
                  </m.div>
                ) : (
                  <m.button
                    key="label"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: duration.fast }}
                    onClick={handleBudgetEditStart}
                    className="-my-2.5 flex min-h-11 items-center gap-1.5 text-[0.8125rem] transition-colors hover:text-[var(--text-primary)]"
                    style={{ color: "var(--text-muted)" }}
                    aria-label="Edit monthly budget"
                  >
                    {effectiveBudget > 0 ? (
                      <span>
                        of <span className="font-numeric font-medium" style={{ color: "var(--text-secondary)" }}>{formatCurrency(effectiveBudget)}</span> budget
                      </span>
                    ) : "Set a budget"}
                    <Pencil size={12} aria-hidden="true" />
                  </m.button>
                )}
              </AnimatePresence>
            ) : <span />}
            {effectiveBudget > 0 && !editingBudget && (
              <span className="font-numeric text-[0.8125rem] font-medium" style={{ color: budgetUsedPercent > 100 ? "var(--danger-text)" : "var(--text-secondary)" }}>
                {usedPct}%
              </span>
            )}
          </div>
          {effectiveBudget > 0 && (
            <div
              className="meter-track h-2 w-full"
              style={{ background: "var(--surface-secondary)" }}
              role="progressbar"
              aria-valuenow={Math.min(usedPct, 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Budget: ${usedPct}% of ${formatCurrency(effectiveBudget)} used`}
            >
              <div
                className="meter-fill rounded-full"
                style={{ "--fill": fill, background: meterColor(budgetUsedPercent) } as React.CSSProperties}
              />
            </div>
          )}
        </div>
      )}

      {/* Pace insight — one clear, human line instead of a stat grid */}
      {effectiveBudget > 0 && paceToStayUnder > 0 && (
        <p className="mt-3.5 flex items-start gap-2 text-[0.8125rem] leading-snug" style={{ color: "var(--text-secondary)" }}>
          <span
            className="mt-[0.4em] h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ background: avgDaily > paceToStayUnder ? "var(--warning)" : "var(--success)" }}
            aria-hidden="true"
          />
          <span>
            {avgDaily > paceToStayUnder
              ? `Spending ${formatCurrency(Math.round(avgDaily))}/day — aim for ${formatCurrency(Math.round(paceToStayUnder))} to stay on track`
              : `On track — ${formatCurrency(Math.round(paceToStayUnder))}/day keeps you under budget`}
          </span>
        </p>
      )}

      {/* Quiet day / yesterday repeat */}
      {todayTotal === 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="flex items-center gap-1.5 text-[0.8125rem]" style={{ color: "var(--text-muted)" }}>
            <Coffee size={14} aria-hidden="true" />
            <span>Quiet day so far</span>
          </p>
          {yesterdayExpense && (
            <button
              onClick={() => useUIStore.getState().openAddForm({
                amount: yesterdayExpense.amount,
                category: yesterdayExpense.category,
                remark: yesterdayExpense.remark,
              })}
              className="chip"
            >
              Same as yesterday · {yesterdayExpense.label}
            </button>
          )}
        </div>
      )}

      {/* Daily spend */}
      <div className="mt-5 border-t pt-4" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-[0.8125rem] font-semibold" style={{ color: "var(--text-primary)" }}>Daily spend</h3>
          {effectiveBudget > 0 && paceToStayUnder > 0 && (
            <span className="flex items-center gap-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
              <svg width="14" height="2" viewBox="0 0 14 2" aria-hidden="true">
                <line x1="0" y1="1" x2="14" y2="1" stroke="currentColor" strokeWidth="1.5" strokeDasharray="3 3" />
              </svg>
              Pace to stay under
            </span>
          )}
        </div>
        <SpendingStream
          budgetUsedPercent={budgetUsedPercent}
          dailyValues={dailyValues}
          daysInMonth={daysInMonth}
          dailyBudgetPace={paceToStayUnder}
          anomalyDays={anomalyDays}
          effectiveBudget={effectiveBudget}
          formatCurrency={formatCurrency}
          month={month}
          year={year}
        />
      </div>
    </m.div>
  );
}
