"use client";

interface BudgetBarProps {
  label: string;
  actual: number;
  budget: number;
  color: string;
  formatCurrency: (n: number) => string;
}

function BudgetBar({ label, actual, budget, color, formatCurrency }: BudgetBarProps) {
  const pct = budget > 0 ? Math.min((actual / budget) * 100, 100) : 0;
  const over = actual > budget && budget > 0;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-sm" style={{ color: "var(--text-primary)" }}>
          {label}
        </span>
        <span className="shrink-0 text-xs font-numeric" style={{ color: over ? "var(--danger-text)" : "var(--text-secondary)" }}>
          {formatCurrency(Math.round(actual))}
          {budget > 0 && (
            <span style={{ color: "var(--text-muted)" }}> / {formatCurrency(Math.round(budget))}</span>
          )}
        </span>
      </div>
      {budget > 0 && (
        <div className="meter-track h-1.5" style={{ background: "var(--surface-secondary)" }}>
          <div
            className="meter-fill rounded-full"
            style={{
              "--fill": pct / 100,
              background: over ? "var(--danger)" : `color-mix(in srgb, ${color || "var(--accent)"} 70%, var(--surface))`,
            } as React.CSSProperties}
          />
        </div>
      )}
    </div>
  );
}

export interface CategoryActual {
  id: string;
  label: string;
  color: string;
  actual: number;
  budget: number;
}

interface BudgetVsActualsProps {
  data: CategoryActual[];
  formatCurrency: (n: number) => string;
}

/**
 * Horizontal bar chart showing budget vs actual spend per category.
 * Only shows categories with either a budget set or spend > 0.
 * Categories without a budget show spend amount but no bar.
 */
export function BudgetVsActuals({ data, formatCurrency }: BudgetVsActualsProps) {
  const visible = data
    .filter((d) => d.actual > 0 || d.budget > 0)
    .sort((a, b) => b.actual - a.actual)
    .slice(0, 8);

  if (visible.length === 0) {
    return (
      <p className="text-xs text-center py-4" style={{ color: "var(--text-muted)" }}>
        No category data yet for this month.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      {visible.map((item) => (
        <BudgetBar
          key={item.id}
          label={item.label}
          actual={item.actual}
          budget={item.budget}
          color={item.color}
          formatCurrency={formatCurrency}
        />
      ))}
    </div>
  );
}
