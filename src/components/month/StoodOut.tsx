"use client";

import type { Expense } from "@/types";
import type { MonthLedger } from "./useMonthLedger";

interface StoodOutProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
  onPick: (expense: Expense, el: HTMLElement) => void;
}

const MAX = 4;

/**
 * The expenses that were unusual for their own category.
 *
 * The old "Biggest This Month" ranked by amount, so it was led by rent and
 * SIPs every month — the payments you already know about. Ranking by how
 * far an expense sits from its category's own median surfaces the ones you
 * might not have noticed, and recurring payments are excluded outright
 * because a SIP is never a surprise.
 */
export function StoodOut({ ledger, formatCurrency, onPick }: StoodOutProps) {
  const rows = ledger.outliers.slice(0, MAX);
  if (rows.length === 0) return null;

  return (
    <section aria-label="Stood out" className="es-pad" style={{ marginTop: 30 }}>
      <h2 className="es-display" style={{ margin: 0, fontSize: 19, letterSpacing: "-0.3px", fontWeight: 800 }}>
        These stood out
      </h2>

      <div className="es-perf" style={{ marginTop: 12 }} />
      <div style={{ background: "var(--card)", padding: "2px 16px 8px", borderRadius: "0 0 4px 4px" }}>
        {rows.map((o, i) => {
          const e = o.expense;
          const color = ledger.colors[e.category] ?? "var(--ink)";
          return (
            <button
              key={e.id}
              type="button"
              className="es-btn es-row"
              data-es-origin={`ROW-${e.id}`}
              onClick={(ev) => onPick(e, ev.currentTarget)}
              aria-label={`Edit ${e.remark || ledger.categoryName(e.category)}, ${formatCurrency(e.amount)}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                width: "100%",
                padding: "10px 0",
                borderBottom: i === rows.length - 1 ? "none" : "1px dashed var(--rule-2)",
                animation: "es-print-in .5s cubic-bezier(.2,.9,.3,1) backwards",
                animationDelay: `${(i * 0.06).toFixed(2)}s`,
              }}
            >
              <span style={{ width: 9, height: 9, borderRadius: "50%", background: color, flex: "none" }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span
                  style={{
                    display: "block",
                    fontSize: 14,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {e.remark || ledger.categoryName(e.category)}
                </span>
                <span className="es-mono" style={{ fontSize: 10, letterSpacing: ".6px", color: "var(--ink-4)" }}>
                  DAY {e.day} · USUAL {ledger.categoryName(e.category).toUpperCase()} IS{" "}
                  {formatCurrency(Math.round(o.categoryMedian))}
                </span>
              </span>
              <span className="es-mono" style={{ fontSize: 14, flex: "none" }}>
                {formatCurrency(e.amount)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
