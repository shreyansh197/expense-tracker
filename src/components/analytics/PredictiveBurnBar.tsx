"use client";

import { m } from "framer-motion";
import { TrendingUp } from "lucide-react";
import { duration, ease } from "@/lib/motion/tokens";
import { subMoney } from "@/lib/money";
import type { Forecast } from "@/types";

interface PredictiveBurnBarProps {
  actual: number;
  forecast: Forecast;
  budget: number;
  formatCurrency: (n: number) => string;
  /** Day of month for burn rate label */
  dayOfMonth: number;
  daysInMonth: number;
}

const CONFIDENCE_STYLE: Record<Forecast["confidence"], { bg: string; fg: string }> = {
  high: { bg: "var(--success-soft, var(--surface-secondary))", fg: "var(--success-text)" },
  medium: { bg: "var(--warning-soft, var(--surface-secondary))", fg: "var(--warning-text)" },
  low: { bg: "var(--surface-secondary)", fg: "var(--text-muted)" },
};

/**
 * Actual spend so far plus the projected (estimate) extension to month end,
 * on one scale with the budget marker. The projection is labelled as an
 * estimate with its confidence (FINANCIAL_PSYCHOLOGY §14).
 */
export function PredictiveBurnBar({ actual, forecast, budget, formatCurrency, dayOfMonth, daysInMonth }: PredictiveBurnBarProps) {
  const projected = forecast.projectedTotal;
  const maxValue = Math.max(actual, projected, budget > 0 ? budget : 0, 1);
  const actualPct = Math.min((actual / maxValue) * 100, 100);
  const projectedPct = Math.min((projected / maxValue) * 100, 100);
  const budgetPct = budget > 0 ? Math.min((budget / maxValue) * 100, 100) : 0;
  const isOverBudget = budget > 0 && projected > budget;
  const projectedColor = isOverBudget ? "var(--danger)" : "var(--accent)";
  const confidence = CONFIDENCE_STYLE[forecast.confidence];

  return (
    <div className="border-t pt-5" style={{ borderColor: "var(--border-subtle)" }}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <TrendingUp size={16} strokeWidth={1.8} aria-hidden="true" style={{ color: "var(--text-tertiary)" }} />
          <h3 className="text-section-title">
            Projected spend
          </h3>
        </div>
        <span className="rounded-full px-2.5 py-1 text-xs font-medium leading-none" style={{ background: confidence.bg, color: confidence.fg }}>
          {forecast.confidence} confidence estimate
        </span>
      </div>

      <div
        className="relative h-3 w-full overflow-hidden rounded-full"
        style={{ background: "var(--surface-secondary)" }}
        role="img"
        aria-label={`Spent ${formatCurrency(actual)} by day ${dayOfMonth} of ${daysInMonth}; projected ${formatCurrency(projected)} by month end${
          budget > 0 ? ` against a ${formatCurrency(budget)} budget` : ""
        }.`}
      >
        <m.div
          className="absolute inset-y-0 left-0 z-[1] rounded-full"
          style={{ background: "var(--accent)" }}
          initial={{ width: 0 }}
          animate={{ width: `${actualPct}%` }}
          transition={{ duration: duration.slow, ease: ease.out }}
        />
        {projectedPct > actualPct && (
          <div
            className="absolute inset-y-0 left-0 rounded-full"
            style={{
              // The estimate is a paler extension of the same bar — solid, not hatched.
              width: `${projectedPct}%`,
              background: `color-mix(in srgb, ${projectedColor} 28%, transparent)`,
            }}
          />
        )}
        {budgetPct > 0 && (
          <div className="absolute inset-y-0 z-[2] w-0.5" style={{ left: `clamp(0px, calc(${budgetPct}% - 1px), calc(100% - 2px))`, background: "var(--text-primary)" }} />
        )}
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        <p>
          <span className="font-numeric font-semibold" style={{ color: "var(--text-primary)" }}>{formatCurrency(actual)}</span>
          <span style={{ color: "var(--text-muted)" }}> spent (day {dayOfMonth}/{daysInMonth})</span>
        </p>
        <p className="text-right">
          <span className="font-numeric font-semibold" style={{ color: isOverBudget ? "var(--danger-text)" : "var(--text-primary)" }}>
            ~{formatCurrency(projected)}
          </span>
          <span style={{ color: "var(--text-muted)" }}> projected</span>
        </p>
      </div>

      {isOverBudget && (
        <p className="mt-1.5 rounded-lg px-2.5 py-1.5 text-xs" style={{ background: "var(--danger-soft)", color: "var(--danger-text)" }}>
          On track to exceed budget by {formatCurrency(subMoney(projected, budget))}
        </p>
      )}
    </div>
  );
}
