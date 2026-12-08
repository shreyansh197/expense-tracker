"use client";

import type { MonthLedger } from "./useMonthLedger";

interface MonthRidgeProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
  onPick: (month: number, year: number) => void;
}

/**
 * Six months, one rule each, against the budget.
 *
 * The budget is a single dashed line down the page rather than a tick
 * repeated inside every row, so whether a month cleared it is a matter of
 * which side its rule ends on — readable at a glance, without comparing
 * numbers. The month being viewed is the only one in full ink.
 */
export function MonthRidge({ ledger, formatCurrency, onPick }: MonthRidgeProps) {
  const rows = ledger.ridge;
  if (rows.length < 2) return null;

  const max = Math.max(...rows.map((r) => r.total), ledger.budget, 1);
  const budgetPct = (ledger.budget / max) * 100;

  return (
    <section aria-label="Recent months" className="es-pad" style={{ marginTop: 30 }}>
      {/* The month names say what this is; only the dashed line needs
          naming, and it names itself at the end of the rows. */}

      <div style={{ position: "relative", marginTop: 14 }}>
        {/* One budget line for every month, not a tick per row. */}
        {ledger.budget > 0 && budgetPct < 100 && (
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              left: `calc(68px + (100% - 68px) * ${budgetPct / 100})`,
              top: 0,
              bottom: 16,
              borderLeft: "1.5px dashed var(--ink-4)",
            }}
          />
        )}

        {rows.map((r, i) => (
          <button
            key={`${r.year}-${r.month}`}
            type="button"
            className="es-btn es-row"
            onClick={() => onPick(r.month, r.year)}
            aria-label={`${r.label} ${r.year}, ${formatCurrency(r.total)}`}
            aria-current={r.current ? "true" : undefined}
            style={{ display: "flex", alignItems: "center", gap: 0, width: "100%", height: 34 }}
          >
            <span
              className="es-mono"
              style={{
                width: 68,
                flex: "none",
                fontSize: 11,
                color: r.current ? "var(--ink)" : "var(--ink-4)",
                fontWeight: r.current ? 600 : 500,
              }}
            >
              {r.label}
            </span>
            <span style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
              <span className="es-rule-track" style={{ width: "100%" }}>
                <span
                  className="es-rule"
                  style={{
                    width: `${(r.total / max) * 100}%`,
                    background: r.over ? "var(--over)" : "var(--ink)",
                    opacity: r.current ? 1 : 0.4,
                    animationDelay: `${(i * 0.06).toFixed(2)}s`,
                  }}
                />
              </span>
            </span>
            <span
              className="es-mono"
              style={{
                width: 88,
                flex: "none",
                textAlign: "right",
                fontSize: 11.5,
                paddingLeft: 8,
                color: r.over ? "var(--over)" : r.current ? "var(--ink)" : "var(--ink-3)",
                fontWeight: r.current ? 600 : 500,
              }}
            >
              {formatCurrency(r.total)}
            </span>
          </button>
        ))}
      </div>

      {ledger.budget > 0 && (
        <p
          className="es-mono"
          style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0 0 68px", fontSize: 10, letterSpacing: ".8px", color: "var(--ink-4)" }}
        >
          {/* The same dashed stroke as the line it names, rather than a
              glyph that only approximates it. */}
          <span style={{ width: 0, height: 12, borderLeft: "1.5px dashed var(--ink-4)" }} />
          {formatCurrency(ledger.budget)} BUDGET
        </p>
      )}
    </section>
  );
}
