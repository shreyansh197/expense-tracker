"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useExpenses } from "@/hooks/useExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useUIStore } from "@/stores/uiStore";
import { useCalculations } from "@/hooks/useCalculations";
import type { CategoryTotal, DailyTotal, StackedDailyTotal, Forecast, AnomalyResult } from "@/types";
import { nextRolloverHistory } from "@/lib/onboarding";
import { getSyncCounters, onSyncCountersChange, waitForFirstPull } from "@/lib/syncEngine";
import { rolloverMonthsToCompute } from "@/lib/rolloverMonths";

interface CalculationsContextValue {
  monthlyTotal: number;
  remaining: number;
  budgetUsedPercent: number;
  avgDaily: number;
  categoryTotals: CategoryTotal[];
  dailyTotals: DailyTotal[];
  stackedDailyTotals: StackedDailyTotal[];
  topCategory: CategoryTotal | null;
  daysInMonth: number;
  elapsedDays: number;
  daysRemaining: number;
  paceToStayUnder: number;
  forecast: Forecast;
  anomalies: AnomalyResult[];
  effectiveBudget: number;
  /** The start month's days before sign-up, as the budget counts them (lib/onboarding startMonthCredit). */
  startCredit: { usedBefore: number; logged: number; credit: number; unlogged: number };
}

const DEFAULTS: CalculationsContextValue = {
  monthlyTotal: 0,
  remaining: 0,
  budgetUsedPercent: 0,
  avgDaily: 0,
  categoryTotals: [],
  dailyTotals: [],
  stackedDailyTotals: [],
  topCategory: null,
  daysInMonth: 30,
  elapsedDays: 0,
  daysRemaining: 30,
  paceToStayUnder: 0,
  forecast: { projectedTotal: 0, projectedRemaining: 0, confidence: "low", method: "linear", historicalMonths: 0 },
  anomalies: [],
  effectiveBudget: 0,
  startCredit: { usedBefore: 0, logged: 0, credit: 0, unlogged: 0 },
};

const CalculationsContext = createContext<CalculationsContextValue>(DEFAULTS);

export function CalculationsProvider({ children }: { children: React.ReactNode }) {
  const { currentMonth, currentYear } = useUIStore();
  const dayKey = useUIStore((s) => s.dayKey);
  const { settings, updateSettings } = useSettings();
  const { expenses } = useExpenses(currentMonth, currentYear);

  const calcs = useCalculations(
    expenses,
    settings.categories,
    settings.salary,
    currentMonth,
    currentYear,
    settings.rolloverEnabled,
    settings.rolloverHistory,
    settings.currency,
    settings.multiCurrencyEnabled,
    settings.monthlyBudgets,
    settings.dismissedRecurringSuggestions,
    settings.recurringExpenses,
  );

  // True once a pull has succeeded. A boolean, so polls cost no re-render.
  const [pulled, setPulled] = useState(() => getSyncCounters().lastPullAt > 0);
  useEffect(() => onSyncCountersChange((c) => setPulled(c.lastPullAt > 0)), []);

  // Auto-compute rollover for past months when rollover is enabled
  const computingRef = useRef(false);
  useEffect(() => {
    if (!settings.rolloverEnabled || !settings.salary || computingRef.current) return;
    computingRef.current = true;

    (async () => {
      try {
        const wid = (await import("@/lib/authClient")).getActiveWorkspaceId();
        if (!wid) return;

        // A leftover is frozen once computed and then synced to every device, so
        // never work it out from a half-synced history (a new phone before its
        // first pull). Not pulled yet: do nothing, a later run will do it.
        await waitForFirstPull();
        if (getSyncCounters().lastPullAt === 0) return;

        const history = settings.rolloverHistory ?? {};

        // Compute for the last 6 months (if not already stored). The sum is
        // nextRolloverHistory's: the month's figure plus the start-month
        // credit, less what it spent; months already stored, months with no
        // budget and months with no entries (can't tell "no tracking" from
        // "spent nothing") are left alone.
        const months = [];
        for (const { key, month: pm, year: py } of rolloverMonthsToCompute(new Date())) {
          if (history[key] !== undefined) continue; // Already computed
          const { db } = await import("@/lib/db");
          const rows = await db.expenses
            .where("[workspaceId+month+year]")
            .equals([wid, pm, py])
            .toArray();
          months.push({ key, month: pm, year: py, rows });
        }

        const next = nextRolloverHistory(history, months, settings);
        if (next.changed) {
          updateSettings({ rolloverHistory: next.history });
        }
      } finally {
        computingRef.current = false;
      }
    })();
  }, [settings.rolloverEnabled, settings.salary, settings.rolloverHistory, settings.monthlyBudgets, settings.dismissedRecurringSuggestions, updateSettings, dayKey, pulled]);

  return (
    <CalculationsContext.Provider value={calcs}>
      {children}
    </CalculationsContext.Provider>
  );
}

export function useCalculationsContext() {
  return useContext(CalculationsContext);
}
