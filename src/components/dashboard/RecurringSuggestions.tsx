"use client";

import { useMemo, useCallback } from "react";
import { Plus, X, Repeat } from "lucide-react";
import { useCurrency } from "@/hooks/useCurrency";
import { useSettings } from "@/hooks/useSettings";
import { useExpenses } from "@/hooks/useExpenses";
import { buildCategoryMap } from "@/lib/categories";
import { detectRecurringPatterns, type RecurringSuggestion } from "@/lib/recurringDetection";
import { useToast } from "@/components/ui/Toast";
import type { RecurringExpense } from "@/types";

export function RecurringSuggestions() {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { toast } = useToast();
  const catMap = buildCategoryMap(settings.customCategories, settings.hiddenDefaults);
  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();

  // Gather expenses from the last 6 months for pattern analysis
  const months: Array<{ month: number; year: number }> = useMemo(() => {
    const result: Array<{ month: number; year: number }> = [];
    let m = currentMonth;
    let y = currentYear;
    for (let i = 0; i < 6; i++) {
      result.push({ month: m, year: y });
      m--;
      if (m <= 0) { m = 12; y--; }
    }
    return result;
  }, [currentMonth, currentYear]);

  // Load expenses for each month
  const { expenses: m0 } = useExpenses(months[0].month, months[0].year);
  const { expenses: m1 } = useExpenses(months[1].month, months[1].year);
  const { expenses: m2 } = useExpenses(months[2].month, months[2].year);
  const { expenses: m3 } = useExpenses(months[3].month, months[3].year);
  const { expenses: m4 } = useExpenses(months[4].month, months[4].year);
  const { expenses: m5 } = useExpenses(months[5].month, months[5].year);

  const allExpenses = useMemo(
    () => [...m0, ...m1, ...m2, ...m3, ...m4, ...m5],
    [m0, m1, m2, m3, m4, m5],
  );

  const existingRecurringIds = useMemo(
    () => new Set((settings.recurringExpenses || []).map((r) => r.id)),
    [settings.recurringExpenses],
  );

  const suggestions = useMemo(
    () => detectRecurringPatterns(
      allExpenses,
      settings.dismissedRecurringSuggestions ?? [],
      existingRecurringIds,
    ),
    [allExpenses, settings.dismissedRecurringSuggestions, existingRecurringIds],
  );

  const handleAccept = useCallback(
    (suggestion: RecurringSuggestion) => {
      const newRecurring: RecurringExpense = {
        id: crypto.randomUUID(),
        category: suggestion.category,
        amount: suggestion.averageAmount,
        day: suggestion.averageDay,
        remark: suggestion.remark,
        frequency: "monthly",
        active: true,
        createdAt: Date.now(),
      };
      updateSettings({
        recurringExpenses: [...(settings.recurringExpenses || []), newRecurring],
      });
      toast(`Added "${suggestion.remark || catMap[suggestion.category]?.label || suggestion.category}" as recurring`, "success");
    },
    [settings.recurringExpenses, updateSettings, toast, catMap],
  );

  const handleDismiss = useCallback(
    (key: string) => {
      updateSettings({
        dismissedRecurringSuggestions: [
          ...(settings.dismissedRecurringSuggestions ?? []),
          key,
        ],
      });
    },
    [settings.dismissedRecurringSuggestions, updateSettings],
  );

  if (suggestions.length === 0) {
    return (
      <div className="card p-5">
        <div className="mb-2 flex items-center gap-2">
          <Repeat size={16} strokeWidth={1.8} style={{ color: "var(--text-tertiary)" }} aria-hidden="true" />
          <h3 className="text-section-title">Recurring patterns</h3>
        </div>
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          We&apos;ll spot your recurring expenses over time — keep logging to unlock insights.
        </p>
      </div>
    );
  }

  return (
    <div className="card p-5">
      <div className="mb-1 flex items-center gap-2">
        <Repeat size={16} strokeWidth={1.8} style={{ color: "var(--text-tertiary)" }} aria-hidden="true" />
        <h3 className="text-section-title">Looks recurring</h3>
      </div>
      <p className="mb-1 text-xs" style={{ color: "var(--text-muted)" }}>
        Add these so they log themselves each month.
      </p>

      <ul className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
        {suggestions.slice(0, 3).map((s) => {
          const meta = catMap[s.category];
          const label = s.remark || meta?.label || s.category;
          const pct = Math.round(s.confidence * 100);

          return (
            <li
              key={s.key}
              className="flex items-center gap-3 py-2.5"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {/* Category dot */}
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ background: meta?.color || "var(--category-fallback)" }}
                aria-hidden="true"
              />

              {/* Info */}
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                  {label}
                </p>
                <p className="mt-0.5 truncate text-xs" style={{ color: "var(--text-muted)" }}>
                  <span className="font-numeric">~{formatCurrency(s.averageAmount)}</span> · around day {s.averageDay} · {s.matchCount} months
                </p>
              </div>

              {/* Actions */}
              <div className="-mr-2 flex items-center">
                <button
                  onClick={() => handleDismiss(s.key)}
                  className="flex h-11 w-11 items-center justify-center rounded-ui-full transition-colors hover:bg-[var(--surface-secondary)]"
                  style={{ color: "var(--text-tertiary)" }}
                  aria-label={`Dismiss ${label} suggestion`}
                  title="Dismiss"
                >
                  <X size={18} aria-hidden="true" />
                </button>
                <button
                  onClick={() => handleAccept(s)}
                  className="flex h-11 w-11 items-center justify-center rounded-ui-full"
                  aria-label={`Add ${label} as recurring`}
                  title={`Add as recurring · ${pct}% match`}
                >
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-ui-full"
                    style={{ background: "var(--accent-soft)", color: "var(--accent)" }}
                  >
                    <Plus size={17} aria-hidden="true" />
                  </span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      {suggestions.length > 3 && (
        <p className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
          +{suggestions.length - 3} more pattern{suggestions.length - 3 !== 1 ? "s" : ""} detected
        </p>
      )}
    </div>
  );
}
