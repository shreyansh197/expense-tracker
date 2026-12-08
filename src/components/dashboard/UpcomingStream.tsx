"use client";

import { useMemo } from "react";
import { Calendar } from "lucide-react";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { getAllCategories, buildCategoryMap } from "@/lib/categories";
import { addMoney } from "@/lib/money";
import { getPlannedByDay } from "@/lib/dayLedger";
import { useExpenses } from "@/hooks/useExpenses";
import type { RecurringExpense } from "@/types";

interface UpcomingItem {
  recurring: RecurringExpense;
  daysUntil: number;
  categoryLabel: string;
  categoryIcon: string;
  categoryColor: string;
}

/**
 * Upcoming Stream — shows the next 7 days of recurring expenses
 * that haven't been logged yet this month. Gives users forward
 * visibility into predictable outflows.
 */
export function UpcomingStream() {
  const { settings } = useSettings();
  const { formatCurrency } = useCurrency();
  const now = new Date();
  const { expenses } = useExpenses(now.getMonth() + 1, now.getFullYear());

  const categoryMap = useMemo(
    () => buildCategoryMap(getAllCategories(settings.customCategories, settings.hiddenDefaults)),
    [settings.customCategories, settings.hiddenDefaults],
  );

  const upcoming = useMemo(() => {
    const recurringExpenses = settings.recurringExpenses ?? [];
    const active = recurringExpenses.filter((r: RecurringExpense) => r.active);
    if (active.length === 0) return [];

    const date = new Date();
    const today = date.getDate();

    // Honour each rule's frequency and skip occurrences already logged.
    const planned = getPlannedByDay(active, expenses, date.getMonth() + 1, date.getFullYear(), today);
    const items: UpcomingItem[] = [];
    for (const [day, list] of planned) {
      const daysUntil = day - today;
      if (daysUntil > 7) continue;
      for (const { recurring: r } of list) {

      const meta = categoryMap[r.category];
      items.push({
        recurring: r,
        daysUntil,
        categoryLabel: meta?.label ?? r.category,
        categoryIcon: meta?.icon ?? "📦",
        categoryColor: meta?.color ?? "var(--text-muted)",
      });
      }
    }

    // Sort by soonest first
    items.sort((a, b) => a.daysUntil - b.daysUntil);
    return items;
  }, [settings.recurringExpenses, categoryMap, expenses]);

  if (upcoming.length === 0) return null;

  const totalUpcoming = upcoming.reduce((sum, item) => addMoney(sum, item.recurring.amount), 0);

  return (
    <div className="card p-5">
      <div className="mb-1 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar size={16} strokeWidth={1.8} style={{ color: "var(--text-tertiary)" }} aria-hidden="true" />
          <h3 className="text-section-title">Upcoming</h3>
        </div>
        <span className="text-xs font-numeric" style={{ color: "var(--text-muted)" }}>{formatCurrency(totalUpcoming)} this week</span>
      </div>

      <ul className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
        {upcoming.map((item) => (
          <li
            key={`${item.recurring.id}-${item.daysUntil}`}
            className="flex items-center gap-3 py-3 last:pb-0"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <CategoryIcon icon={item.categoryIcon} color={item.categoryColor} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                {item.recurring.remark || item.categoryLabel}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-xs" style={{ color: "var(--text-muted)" }}>
                {item.recurring.remark && (
                  <span className="truncate max-w-[110px]">{item.categoryLabel}</span>
                )}
                {item.recurring.remark && <span aria-hidden="true">·</span>}
                <span style={item.daysUntil === 0 ? { color: "var(--accent)", fontWeight: 600 } : undefined}>
                  {item.daysUntil === 0 ? "Today" : item.daysUntil === 1 ? "Tomorrow" : `In ${item.daysUntil} days`}
                </span>
              </p>
            </div>
            <span className="ml-3 shrink-0 text-sm font-semibold font-numeric" style={{ color: "var(--text-primary)" }}>
              {formatCurrency(item.recurring.amount)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
