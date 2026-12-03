"use client";

import { Award } from "lucide-react";
import { AnalyticsSection } from "@/components/analytics/AnalyticsSection";
import type { CategoryMeta, Expense } from "@/types";

export interface BiggestExpensesProps {
  expenses: readonly Expense[];
  categories: Record<string, Pick<CategoryMeta, "label" | "color" | "bgColor">>;
  formatCurrency: (n: number) => string;
}

/** The selected month's five largest expenses, ranked. */
export function BiggestExpenses({ expenses, categories, formatCurrency }: BiggestExpensesProps) {
  return (
    <AnalyticsSection
      title="Biggest This Month"
      icon={Award}
      info={<p className="text-xs leading-relaxed">Your five largest individual expenses this month, ranked by amount. Edit them from the Expenses page.</p>}
    >
      {expenses.length === 0 ? (
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>No expenses yet this month.</p>
      ) : (
        <ol className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
          {expenses.map((e, i) => {
            const cat = categories[e.category];
            return (
              <li key={e.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0" style={{ borderColor: "var(--border-subtle)" }}>
                <span
                  aria-hidden="true"
                  className="w-4 shrink-0 text-center text-[0.8125rem] font-medium font-numeric"
                  style={{ color: "var(--text-tertiary)" }}
                >
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" style={{ color: "var(--text-primary)" }}>
                    {e.remark || cat?.label || e.category}
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs" style={{ color: "var(--text-muted)" }}>
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: cat?.color || "var(--category-fallback)" }} aria-hidden="true" />
                    {cat?.label || e.category} · Day {e.day}
                  </p>
                </div>
                <span className="shrink-0 text-sm font-semibold font-numeric" style={{ color: "var(--text-primary)" }}>
                  {formatCurrency(e.amount)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </AnalyticsSection>
  );
}
