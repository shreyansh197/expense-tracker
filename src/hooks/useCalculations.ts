"use client";

import { useMemo, useState, useEffect } from "react";
import {
  getMonthlyTotal,
  getMonthlySaving,
  getAllCategoryTotals,
  getAllDailyTotals,
  getStackedDailyTotals,
  getAverageDailySpend,
  getBudgetUsedPercent,
  getTopCategory,
  getElapsedDays,
  getDaysRemaining,
  getPaceToStayUnder,
  isPastMonth,
  getEomForecast,
  getWeightedForecast,
  detectAnomalies,
} from "@/lib/calculations";
import { getDaysInMonth } from "@/lib/utils";
import { addMoney } from "@/lib/money";
import { fetchRates, convert, getFallbackRates } from "@/lib/exchangeRates";
import { db } from "@/lib/db";
import { getActiveWorkspaceId } from "@/lib/authClient";
import type { Expense, CategoryId, DailyTotal, CategoryTotal, StackedDailyTotal, Forecast, AnomalyResult, RecurringExpense } from "@/types";
import { resolveMonthBudgetFor, startMonthCredit } from "@/lib/onboarding";
import { useUIStore } from "@/stores/uiStore";

export function useCalculations(
  expenses: Expense[],
  categories: CategoryId[],
  salary: number,
  month: number,
  year: number,
  rolloverEnabled?: boolean,
  rolloverHistory?: Record<string, number>,
  baseCurrency?: string,
  multiCurrencyEnabled?: boolean,
  monthlyBudgets?: Record<string, number>,
  dismissedRecurringSuggestions?: string[],
  recurringExpenses?: RecurringExpense[],
) {
  // A new day is a new answer: elapsed/remaining days read the clock, so they
  // must be recomputed when the day rolls over (see useDayRollover).
  const dayKey = useUIStore((s) => s.dayKey);
  const daysInMonth = useMemo(() => getDaysInMonth(month, year), [month, year]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- dayKey: the body reads the clock
  const elapsedDays = useMemo(() => getElapsedDays(month, year), [month, year, dayKey]);

  // Fetch exchange rates when multi-currency is active
  const [rates, setRates] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    if (!multiCurrencyEnabled || !baseCurrency) return;
    let cancelled = false;
    fetchRates(baseCurrency).then((r) => {
      if (!cancelled) setRates(r);
    });
    return () => { cancelled = true; };
  }, [multiCurrencyEnabled, baseCurrency]);

  // Also re-fetch when expenses with foreign currencies appear
  const hasForeignExpenses = useMemo(
    () => multiCurrencyEnabled && expenses.some((e) => e.currency && e.currency !== baseCurrency),
    [expenses, multiCurrencyEnabled, baseCurrency],
  );
  useEffect(() => {
    if (!hasForeignExpenses || !baseCurrency || rates) return;
    let cancelled = false;
    fetchRates(baseCurrency).then((r) => {
      if (!cancelled) setRates(r);
    });
    return () => { cancelled = true; };
  }, [hasForeignExpenses, baseCurrency, rates]);

  // Normalize expenses: convert foreign-currency amounts to base currency
  const normalizedExpenses = useMemo(() => {
    if (!multiCurrencyEnabled || !baseCurrency) return expenses;
    const effectiveRates = rates ?? getFallbackRates(baseCurrency);
    const hasForeign = expenses.some((e) => e.currency && e.currency !== baseCurrency);
    if (!hasForeign) return expenses;
    return expenses.map((e) => {
      if (!e.currency || e.currency === baseCurrency) return e;
      return { ...e, amount: convert(e.amount, e.currency, baseCurrency, effectiveRates) };
    });
  }, [expenses, multiCurrencyEnabled, rates, baseCurrency]);

  // Calculate effective budget with per-month override, rollover and the
  // start month's credit. Same resolution the push cron uses, so alerts and
  // screen agree.
  const effectiveBudget = useMemo(
    () =>
      resolveMonthBudgetFor(
        { salary, monthlyBudgets, rolloverEnabled, rolloverHistory, dismissedRecurringSuggestions, recurringExpenses },
        month,
        year,
        normalizedExpenses,
      ),
    [salary, rolloverEnabled, rolloverHistory, month, year, monthlyBudgets, dismissedRecurringSuggestions, recurringExpenses, normalizedExpenses],
  );

  // The same credit, itemised for "How this number is worked out".
  const startCredit = useMemo(
    () => startMonthCredit(dismissedRecurringSuggestions, salary, normalizedExpenses, month, year, recurringExpenses),
    [dismissedRecurringSuggestions, salary, normalizedExpenses, month, year, recurringExpenses],
  );

  const monthlyTotal = useMemo(
    () => getMonthlyTotal(normalizedExpenses, month, year),
    [normalizedExpenses, month, year],
  );

  const remaining = useMemo(
    () => getMonthlySaving(effectiveBudget, monthlyTotal),
    [effectiveBudget, monthlyTotal]
  );

  const budgetUsedPercent = useMemo(
    () => getBudgetUsedPercent(monthlyTotal, effectiveBudget),
    [monthlyTotal, effectiveBudget]
  );

  const avgDaily = useMemo(
    () => getAverageDailySpend(monthlyTotal, elapsedDays),
    [monthlyTotal, elapsedDays]
  );

  const categoryTotals: CategoryTotal[] = useMemo(
    () => getAllCategoryTotals(normalizedExpenses, categories, month, year),
    [normalizedExpenses, categories, month, year]
  );

  const dailyTotals: DailyTotal[] = useMemo(
    () => getAllDailyTotals(normalizedExpenses, month, year, daysInMonth),
    [normalizedExpenses, month, year, daysInMonth]
  );

  const stackedDailyTotals: StackedDailyTotal[] = useMemo(
    () => getStackedDailyTotals(normalizedExpenses, categories, month, year, daysInMonth),
    [normalizedExpenses, categories, month, year, daysInMonth]
  );

  const topCategory = useMemo(
    () => getTopCategory(normalizedExpenses, categories, month, year),
    [normalizedExpenses, categories, month, year]
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps -- dayKey: the body reads the clock
  const daysRemaining = useMemo(() => getDaysRemaining(month, year), [month, year, dayKey]);

  const paceToStayUnder = useMemo(
    () => getPaceToStayUnder(remaining, daysRemaining, isPastMonth(month, year)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dayKey: isPastMonth reads the clock
    [remaining, daysRemaining, month, year, dayKey]
  );

  // Fetch historical monthly totals from IDB for weighted forecast
  const [historicalTotals, setHistoricalTotals] = useState<number[]>([]);
  const [historicalExpenses, setHistoricalExpenses] = useState<Expense[]>([]);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Look back 5 months before the current month
        const months: Array<{ m: number; y: number }> = [];
        let pm = month;
        let py = year;
        for (let i = 0; i < 5; i++) {
          pm--;
          if (pm <= 0) { pm = 12; py--; }
          months.push({ m: pm, y: py });
        }
        months.reverse(); // oldest first

        const totals: number[] = [];
        const allHist: Expense[] = [];
        const wid = getActiveWorkspaceId();
        for (const { m, y } of months) {
          const exps = wid
            ? await db.expenses.where("[workspaceId+month+year]").equals([wid, m, y]).toArray()
            : await db.expenses.where({ month: m, year: y }).toArray();
          const active = exps.filter((e) => !e.deletedAt);
          const total = active.reduce((s, e) => addMoney(s, e.amount), 0);
          totals.push(total);
          for (const e of active) {
            allHist.push({
              id: e.id,
              category: e.category,
              amount: e.amount,
              currency: e.currency,
              day: e.day,
              month: e.month,
              year: e.year,
              remark: e.remark ?? "",
              isRecurring: false,
              createdAt: 0,
              updatedAt: 0,
              deletedAt: null,
              deviceId: "",
            });
          }
        }
        if (!cancelled) {
          setHistoricalTotals(totals);
          setHistoricalExpenses(allHist);
        }
      } catch {
        // IDB not available — keep empty
      }
    })();
    return () => { cancelled = true; };
  }, [month, year]);

  const forecast: Forecast = useMemo(() => {
    // Use weighted forecast if we have ≥2 months of non-zero history
    const nonZeroHistory = historicalTotals.filter((t) => t > 0);
    if (nonZeroHistory.length >= 2) {
      const allExpenses = [...historicalExpenses, ...normalizedExpenses];
      return getWeightedForecast(
        monthlyTotal, effectiveBudget, elapsedDays, daysInMonth,
        month, year, nonZeroHistory, allExpenses,
      );
    }
    return getEomForecast(monthlyTotal, effectiveBudget, elapsedDays, daysInMonth);
  }, [monthlyTotal, effectiveBudget, elapsedDays, daysInMonth, month, year, historicalTotals, historicalExpenses, normalizedExpenses]);

  // Only compute anomalies after ≥7 elapsed days AND ≥10 expenses — sparse data produces unreliable z-scores
  const anomalies: AnomalyResult[] = useMemo(
    () => elapsedDays >= 7 && normalizedExpenses.length >= 10
      ? detectAnomalies(normalizedExpenses, month, year)
      : [],
    [normalizedExpenses, month, year, elapsedDays]
  );

  return useMemo(
    () => ({
      monthlyTotal,
      remaining,
      budgetUsedPercent,
      avgDaily,
      categoryTotals,
      dailyTotals,
      stackedDailyTotals,
      topCategory,
      daysInMonth,
      elapsedDays,
      daysRemaining,
      paceToStayUnder,
      forecast,
      anomalies,
      effectiveBudget,
      startCredit,
    }),
    [
      monthlyTotal,
      remaining,
      budgetUsedPercent,
      avgDaily,
      categoryTotals,
      dailyTotals,
      stackedDailyTotals,
      topCategory,
      daysInMonth,
      elapsedDays,
      daysRemaining,
      paceToStayUnder,
      forecast,
      anomalies,
      effectiveBudget,
      startCredit,
    ],
  );
}
