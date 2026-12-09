"use client";

import { useEffect, useRef, useState } from "react";
import type { MonthLedger } from "./useMonthLedger";

interface MonthForecastLineProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
}

/**
 * Count to `target` once, on first mount, so the projection settles into place
 * the way the bar above it draws in — the same motion language as the Home
 * odometer and the month recap. Later changes to the figure jump, not crawl,
 * and reduced motion skips straight to the value.
 */
function useCountUp(target: number, ms = 650): number {
  const [value, setValue] = useState(target);
  const done = useRef(false);
  useEffect(() => {
    if (done.current) {
      setValue(target);
      return;
    }
    done.current = true;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    const from = Math.round(target * 0.62);
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setValue(Math.round(from + (target - from) * e));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    setValue(from);
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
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
  // Hooks run on every render, before any early return, so a month that
  // ends while this screen is open can't change the hook order.
  const projectedShown = useCountUp(Math.round(forecast.projected));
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
        style={{ fontSize: 24, lineHeight: 1, color: over ? "var(--over)" : "var(--ink)", fontVariantNumeric: "tabular-nums" }}
      >
        {formatCurrency(projectedShown)}
      </span>
      <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-4)", letterSpacing: "0.3px" }}>
        <span style={{ opacity: 0.75 }}>likely </span>
        {formatCurrency(Math.round(forecast.low))}–{formatCurrency(Math.round(forecast.high))}
      </span>
    </section>
  );
}
