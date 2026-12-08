"use client";

import type { MonthLedger } from "./useMonthLedger";

interface MonthForecastLineProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
}

/**
 * Where the month is heading — one line.
 *
 * This used to be a section of its own: a label, a display figure, a range,
 * a band chart with a budget marker, a confidence tag and a three-line
 * paragraph explaining the model. That is a lot of furniture for a number
 * nobody reads twice, and explaining the method is not the same as telling
 * someone about their money.
 *
 * What survives is the figure, the range it sits in, and the fact that the
 * range is the honest part. The budget comparison is already made by the
 * bar above, so it is not made again here.
 */
export function MonthForecastLine({ ledger, formatCurrency }: MonthForecastLineProps) {
  const { forecast, budget } = ledger;
  if (forecast.remainingDays <= 0) return null;

  const over = budget > 0 && forecast.projected > budget;

  return (
    <section
      aria-label="Forecast"
      className="es-pad"
      style={{ marginTop: 18, display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}
    >
      <span className="es-mono" style={{ fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
        HEADING FOR
      </span>
      <span
        className="es-display"
        style={{ fontSize: 24, lineHeight: 1, color: over ? "var(--over)" : "var(--ink)" }}
      >
        {formatCurrency(Math.round(forecast.projected))}
      </span>
      <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-4)" }}>
        {formatCurrency(Math.round(forecast.low))}–{formatCurrency(Math.round(forecast.high))}
      </span>
    </section>
  );
}
