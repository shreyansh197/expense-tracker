"use client";

import { sumMoney } from "@/lib/money";
import type { HomeLedger } from "./useHomeLedger";

interface ComingUpProps {
  ledger: HomeLedger;
  /** The day figure the bills are already taken out of; null to say nothing. */
  perDay: number | null;
  onPick: (day: number) => void;
  formatCurrency: (n: number) => string;
}

/**
 * The bills still to come this month, as a receipt.
 *
 * Only shown where there is room for it (an iPad; paper.css hides it on a
 * phone, where the calendar's dashed rings already say the same thing).
 * Every line is a recurring payment that has not logged itself yet; tapping
 * one prints that day's receipt, the same as tapping its ring. The footer
 * says the thing people worry about: that money is already out of the
 * day's figure, so it will not knock it down when it lands.
 */
export function ComingUp({ ledger, perDay, onPick, formatCurrency }: ComingUpProps) {
  const { today, month, year, plannedByDay, categoryName } = ledger;

  const bills = [...plannedByDay.entries()]
    .filter(([d]) => d >= today)
    .sort(([a], [b]) => a - b)
    .flatMap(([d, items]) => items.map((p) => ({ day: d, id: p.recurring.id, name: p.recurring.remark || categoryName(p.recurring.category), amount: p.recurring.amount })));

  const total = sumMoney(bills.map((b) => b.amount));

  const when = (d: number) => {
    const date = new Date(year, month - 1, d);
    const name = date.toLocaleString("en", { weekday: "short" });
    const gap = d - today;
    return `${name} ${d} · ${gap === 0 ? "today" : gap === 1 ? "tomorrow" : `in ${gap} days`}`;
  };

  return (
    <section aria-label="Coming up" className="es-coming es-fade" style={{ animationDelay: ".12s" }}>
      <div className="es-perf" />
      <div
        style={{
          flex: 1,
          background: "var(--card)",
          borderRadius: "0 0 6px 6px",
          padding: "12px 20px 14px",
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            paddingBottom: 10,
            borderBottom: "1px dashed var(--rule)",
          }}
        >
          <span className="es-grp">Coming up</span>
          {total > 0 && (
            <span className="es-mono" style={{ fontSize: 12.5, color: "var(--ink-3)" }}>
              {formatCurrency(total)} this month
            </span>
          )}
        </div>

        {bills.length === 0 ? (
          <p style={{ margin: 0, padding: "14px 0", fontSize: 13.5, color: "var(--ink-3)" }}>
            No bills left this month.
          </p>
        ) : (
          bills.map((b) => (
            <button
              key={`${b.day}-${b.id}`}
              type="button"
              className="es-btn es-press"
              onClick={() => onPick(b.day)}
              aria-label={`${b.name}, ${formatCurrency(b.amount)}, ${when(b.day)}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 12,
                minHeight: 46,
                width: "100%",
                textAlign: "left",
                borderBottom: "1px dashed var(--rule-2)",
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  width: 24,
                  height: 24,
                  flex: "none",
                  borderRadius: "50%",
                  border: "1.5px dashed var(--ink)",
                  boxSizing: "border-box",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 10,
                  color: "var(--ink-2)",
                }}
              >
                {b.day}
              </span>
              <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
                <span style={{ fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.name}</span>
                <span style={{ fontSize: 12, color: "var(--ink-3)" }}>{when(b.day)}</span>
              </span>
              <span className="es-mono" style={{ fontSize: 14 }}>
                −{formatCurrency(b.amount)}
              </span>
            </button>
          ))
        )}

        {perDay !== null && perDay > 0 && total > 0 && (
          <span style={{ marginTop: "auto", paddingTop: 12, fontSize: 12.5, color: "var(--ink-3)" }}>
            Already counted in your {formatCurrency(Math.round(perDay))} a day.
          </span>
        )}
      </div>
    </section>
  );
}
