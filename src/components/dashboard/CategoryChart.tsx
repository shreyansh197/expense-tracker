"use client";

import { useId, useState } from "react";
import { m } from "framer-motion";
import { spring } from "@/lib/motion/tokens";
import { Table2, PieChart as PieChartIcon, BarChart3 } from "lucide-react";
import { buildCategoryMap } from "@/lib/categories";
import { useCurrency } from "@/hooks/useCurrency";
import { useSettings } from "@/hooks/useSettings";
import { EmptyState } from "@/components/ui/EmptyState";
import { ChartIllustration } from "@/components/ui/illustrations";
import { DonutChart } from "@/components/ui/charts";
import type { CategoryTotal, Expense } from "@/types";
import type { ReactNode } from "react";

interface CategoryChartProps {
  categoryTotals: CategoryTotal[];
  onCategoryClick?: (categorySlug: string) => void;
  categoryBudgets?: Record<string, number>;
  expenses?: Expense[];
  headerLeft?: ReactNode;
  /** CategoryLegend only: show the top N categories (all when omitted). */
  limit?: number;
}

export function CategoryChart({ categoryTotals, onCategoryClick, categoryBudgets, expenses, headerLeft }: CategoryChartProps) {
  const [showTable, setShowTable] = useState(false);
  const thumbId = useId();
  const { settings } = useSettings();
  const { formatCurrency } = useCurrency();
  const catMap = buildCategoryMap(settings.customCategories);
  const budgets = categoryBudgets || {};

  const nonZero = categoryTotals.filter((c) => c.total > 0);
  const total = nonZero.reduce((sum, c) => sum + c.total, 0);

  // Count expenses per category
  const expenseCountMap: Record<string, number> = {};
  if (expenses) {
    for (const e of expenses) {
      if (e.deletedAt === null) {
        expenseCountMap[e.category] = (expenseCountMap[e.category] || 0) + 1;
      }
    }
  }

  const data = nonZero
    .sort((a, b) => b.total - a.total)
    .map((c) => ({
      name: catMap[c.category]?.label || c.category,
      value: c.total,
      color: catMap[c.category]?.color || "var(--category-fallback)",
      slug: c.category,
    }));

  if (data.length === 0) {
    return (
      <EmptyState
        icon={PieChartIcon}
        secondaryIcon={BarChart3}
        illustration={<ChartIllustration />}
        title="No spending yet"
        description="Your category breakdown will appear here as you add expenses."
      />
    );
  }

  // Build screen-reader description
  const topThree = data.slice(0, 3).map((d) => `${d.name} ${formatCurrency(d.value)}`).join(", ");
  const chartLabel = `Category breakdown: ${data.length} categories totalling ${formatCurrency(total)}. Top: ${topThree}.`;

  return (
    <div role="img" aria-label={chartLabel}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        {headerLeft}
        <div className="segmented-control" role="group" aria-label="View mode">
          <button
            data-active={!showTable}
            onClick={() => setShowTable(false)}
            className="flex items-center gap-1"
            aria-pressed={!showTable}
          >
            {!showTable && <m.span layoutId={thumbId} className="segmented-thumb" transition={spring.stiff} />}
            <PieChartIcon size={13} />
            Chart
          </button>
          <button
            data-active={showTable}
            onClick={() => setShowTable(true)}
            className="flex items-center gap-1"
            aria-pressed={showTable}
          >
            {showTable && <m.span layoutId={thumbId} className="segmented-thumb" transition={spring.stiff} />}
            <Table2 size={13} />
            Table
          </button>
        </div>
      </div>

      {showTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm" role="table">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-subtle)', color: 'var(--text-secondary)' }} className="text-left text-xs">
                <th className="pb-2 font-medium">Category</th>
                <th className="pb-2 text-right font-medium">Amount</th>
                <th className="pb-2 text-right font-medium">%</th>
                <th className="pb-2 text-right font-medium">Budget</th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => {
                const pct = total > 0 ? Math.round((d.value / total) * 100) : 0;
                const budget = budgets[d.slug];
                const budgetPct = budget ? Math.round((d.value / budget) * 100) : 0;
                return (
                  <tr
                    key={d.slug}
                    className="cursor-pointer transition-colors hover:bg-[var(--surface-secondary)]"
                    style={{ borderBottom: '1px solid var(--border-subtle)' }}
                    onClick={() => onCategoryClick?.(d.slug)}
                    tabIndex={onCategoryClick ? 0 : undefined}
                    onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && onCategoryClick) { e.preventDefault(); onCategoryClick(d.slug); } }}
                    role={onCategoryClick ? "button" : undefined}
                  >
                    <td className="py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                        <span style={{ color: 'var(--text-primary)' }}>{d.name}</span>
                      </div>
                    </td>
                    <td className="py-2 text-right font-medium" style={{ color: 'var(--text-primary)' }}>
                      {formatCurrency(d.value)}
                    </td>
                    <td className="py-2 text-right" style={{ color: 'var(--text-secondary)' }}>{pct}%</td>
                    <td className="py-2 text-right">
                      {budget ? (
                        <span className={budgetPct >= 100 ? "text-err" : budgetPct >= 80 ? "text-warn" : ""} style={budgetPct < 80 ? { color: 'var(--text-muted)' } : undefined}>
                          {budgetPct}%
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <td className="pt-2" style={{ color: 'var(--text-primary)' }}>Total</td>
                <td className="pt-2 text-right" style={{ color: 'var(--text-primary)' }}>{formatCurrency(total)}</td>
                <td className="pt-2 text-right" style={{ color: 'var(--text-secondary)' }}>100%</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className="flex items-center justify-center py-4">
          {/* Screen reader: summarize data in chart view */}
          <p className="sr-only">
            {data.map((d) => `${d.name}: ${formatCurrency(d.value)}`).join(". ")}. Switch to Table view for full details.
          </p>
          <DonutChart
            data={data.map((d) => ({ value: d.value, color: d.color, label: d.name }))}
            size={200}
            thickness={30}
            responsive
          />
        </div>
      )}
    </div>
  );
}

export function CategoryLegend({ categoryTotals, onCategoryClick, categoryBudgets, limit }: CategoryChartProps) {
  const { settings } = useSettings();
  const { formatCurrency } = useCurrency();
  const catMap = buildCategoryMap(settings.customCategories);
  const budgets = categoryBudgets || {};
  const nonZero = categoryTotals.filter((c) => c.total > 0);
  const total = nonZero.reduce((sum, c) => sum + c.total, 0);
  const sorted = [...nonZero].sort((a, b) => b.total - a.total);
  const rows = limit ? sorted.slice(0, limit) : sorted;

  return (
    <div className="-mx-2">
      {rows.map((c) => {
        const meta = catMap[c.category];
        const share = total > 0 ? c.total / total : 0;
        const pct = Math.round(share * 100);
        const budget = budgets[c.category];
        const budgetPct = budget ? Math.round((c.total / budget) * 100) : 0;
        const isOverBudget = budget && c.total > budget;
        const isNearBudget = budget && budgetPct >= 80 && !isOverBudget;
        const color = meta?.color || "var(--category-fallback)";
        return (
          <div
            key={c.category}
            className="rounded-ui-md px-2 py-2.5 transition-colors hover:bg-[var(--surface-secondary)]"
            style={{ cursor: onCategoryClick ? "pointer" : undefined }}
            onClick={() => onCategoryClick?.(c.category)}
            role={onCategoryClick ? "button" : undefined}
            tabIndex={onCategoryClick ? 0 : undefined}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onCategoryClick?.(c.category); }}
          >
            <div className="flex items-baseline gap-3">
              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
                <span className="truncate text-sm" style={{ color: 'var(--text-primary)' }}>
                  {meta?.label || c.category}
                </span>
              </span>
              <span className="text-sm font-medium font-numeric" style={{ color: 'var(--text-primary)' }}>
                {formatCurrency(c.total)}
              </span>
              <span className="w-9 text-right text-xs font-numeric" style={{ color: 'var(--text-muted)' }}>{pct}%</span>
            </div>
            {/* Without a budget the bar is share of the month; with one it is budget used. */}
            <div className="mt-2 flex items-center gap-2 pl-[1.125rem]">
              <div className="meter-track h-1 flex-1" style={{ background: 'var(--surface-secondary)' }}>
                <div
                  className={`meter-fill rounded-full ${
                    budget ? (isOverBudget ? "bg-err" : isNearBudget ? "bg-warn" : "bg-ok") : ""
                  }`}
                  style={{
                    "--fill": budget ? Math.min(budgetPct, 100) / 100 : Math.max(share, 0.01),
                    ...(budget ? {} : { background: `color-mix(in srgb, ${color} 70%, var(--surface))` }),
                  } as React.CSSProperties}
                />
              </div>
              {budget ? (
                <span className={`shrink-0 text-xs font-numeric ${
                  isOverBudget ? "text-err-text font-medium" : isNearBudget ? "text-warn-text font-medium" : ""
                }`} style={!isOverBudget && !isNearBudget ? { color: 'var(--text-muted)' } : undefined}>
                  {isOverBudget
                    ? `Over by ${formatCurrency(c.total - budget)}`
                    : `${budgetPct}% of ${formatCurrency(budget)}`}
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
