"use client";

import { useMemo } from "react";
import { subMoney } from "@/lib/money";
import type { Expense } from "@/types";
import type { HomeLedger } from "./useHomeLedger";

interface DayReceiptProps {
  ledger: HomeLedger;
  day: number;
  /** Bumped on every day change so the card re-prints. */
  nonce: number;
  /** Set while the form has morphed out of one of these rows. */
  morphingOrigin: string | null;
  onEdit: (expense: Expense, el: HTMLElement) => void;
  onEmptyAction: () => void;
  formatCurrency: (n: number) => string;
  /** Fill the space left between the calendar and the quick-log row. */
  grow?: boolean;
  /** True while the month's expenses are still being read. */
  loading?: boolean;
}

/** With room to grow the page shows more of the day before it truncates. */
const MAX_ROWS = 3;
const MAX_ROWS_GROWN = 7;

/**
 * The selected day, printed as a receipt.
 *
 * A perforated top edge, a dashed rule under the header, one line per
 * expense. Tapping a line opens the edit form out of that very line. For a
 * day still to come it lists the recurring payments due instead, in outline
 * rather than solid, because they have not happened yet.
 */
export function DayReceipt({
  ledger,
  day,
  nonce,
  morphingOrigin,
  onEdit,
  onEmptyAction,
  formatCurrency,
  grow,
  loading,
}: DayReceiptProps) {
  const { today, month, year, dailyShare, colors, categoryName } = ledger;
  const future = day > today;

  interface Row {
    key: string;
    name: string;
    category: string;
    amount: number;
    auto: boolean;
    /** Null for a planned recurring payment: there is nothing to edit yet. */
    expense: Expense | null;
  }

  const rows = useMemo<Row[]>(() => {
    if (future) {
      return (ledger.plannedByDay.get(day) ?? []).map((p) => ({
        key: p.recurring.id,
        name: p.recurring.remark || categoryName(p.recurring.category),
        category: p.recurring.category,
        amount: p.recurring.amount,
        auto: true,
        expense: null,
      }));
    }
    return ledger.expensesFor(day).map((e) => ({
      key: e.id,
      name: e.remark || categoryName(e.category),
      category: e.category,
      amount: e.amount,
      auto: !!e.isRecurring,
      expense: e,
    }));
  }, [future, day, ledger, categoryName]);

  const total = future ? ledger.plannedTotalFor(day) : ledger.totalFor(day);
  const over = !future && dailyShare > 0 && total > dailyShare;

  // Today shows the newest entries, a past day the first ones — either way
  // the ones most worth seeing.
  const cap = grow ? MAX_ROWS_GROWN : MAX_ROWS;
  const shown = future || day !== today ? rows.slice(0, cap) : rows.slice(-cap);
  const hidden = rows.length - shown.length;

  const weekday = useMemo(
    () => new Date(year, month - 1, day).toLocaleString("en", { weekday: "short" }).toUpperCase(),
    [year, month, day],
  );
  const monthShort = useMemo(
    () => new Date(year, month - 1, 1).toLocaleString("en", { month: "short" }).toUpperCase(),
    [year, month],
  );

  const title =
    (day === today ? "TODAY" : `${weekday} ${day} ${monthShort}`) +
    (future ? " · COMING UP" : "") +
    (hidden > 0 ? ` · +${hidden} MORE` : "");

  return (
    <section
      aria-label={`${day} ${monthShort}`}
      className="es-pad"
      style={{
        marginTop: 14,
        display: "flex",
        flexDirection: "column",
        flex: grow ? 1 : undefined,
        minHeight: 0,
        animation: `${nonce % 2 ? "es-card-a" : "es-card-b"} .4s cubic-bezier(.3,1.3,.45,1)`,
      }}
    >
      <div className="es-perf" style={{ flex: "none" }} />
      <div
        style={{
          background: "var(--card)",
          padding: "4px 16px 6px",
          borderRadius: "0 0 4px 4px",
          flex: grow ? 1 : undefined,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <div
          style={{
            flex: "none",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 12,
            padding: "4px 0 8px",
            borderBottom: "1px dashed var(--rule)",
          }}
        >
          <span className="es-mono" style={{ fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
            {title}
          </span>
          <span
            className="es-mono"
            style={{ fontSize: 13, fontWeight: 600, color: over ? "var(--over)" : "var(--ink)" }}
          >
            {formatCurrency(total)}
            {future ? " DUE" : over ? ` · ${formatCurrency(Math.round(subMoney(total, dailyShare)))} OVER` : ""}
          </span>
        </div>

        <div className="es-scroll" style={{ flex: grow ? 1 : undefined, minHeight: 0, overflowY: "auto" }}>
        {loading ? (
          // Not "nothing logged" — "not read yet". Changing month re-runs
          // the query and the hook resets to an empty array while it is in
          // flight, which this used to report as fact.
          <div aria-hidden="true" style={{ padding: "14px 0 10px", display: "flex", flexDirection: "column", gap: 12 }}>
            <div className="es-pulse" style={{ height: 11, width: "54%", borderRadius: 6, background: "var(--rule-2)" }} />
            <div className="es-pulse" style={{ height: 11, width: "38%", borderRadius: 6, background: "var(--rule-2)", animationDelay: ".1s" }} />
          </div>
        ) : shown.length === 0 ? (
          <p style={{ margin: 0, padding: "12px 0 8px", fontSize: 13, color: "var(--ink-3)" }}>
            {day === today ? (
              <>
                Nothing yet today.{" "}
                <button
                  type="button"
                  className="es-btn"
                  onClick={onEmptyAction}
                  style={{ textDecoration: "underline", textUnderlineOffset: 2, fontWeight: 600 }}
                >
                  Add the first one
                </button>
                , or tap a category below.
              </>
            ) : (
              "Nothing logged on this day."
            )}
          </p>
        ) : (
          shown.map((r, i) => {
            const color = colors[r.category] ?? "var(--ink-3)";
            const origin = r.expense ? `ROW-${r.expense.id}` : null;
            const editable = !future && !!r.expense;
            return (
              <button
                key={r.key}
                type="button"
                className="es-btn es-row"
                data-es-origin={origin ?? undefined}
                disabled={!editable}
                onClick={(e) => {
                  if (editable && r.expense) onEdit(r.expense, e.currentTarget);
                }}
                aria-label={
                  editable
                    ? `Edit ${r.name}, ${formatCurrency(r.amount)}`
                    : `${r.name}, ${formatCurrency(r.amount)}`
                }
                style={{
                  boxSizing: "border-box",
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  height: 36,
                  borderBottom: "1px dashed var(--rule-2)",
                  opacity: morphingOrigin && morphingOrigin === origin ? 0 : 1,
                  animation: "es-print-in .55s cubic-bezier(.2,.9,.3,1) backwards",
                  animationDelay: `${(i * 0.05).toFixed(2)}s`,
                }}
              >
                <span
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: "50%",
                    boxSizing: "border-box",
                    flex: "none",
                    // A 9px dashed circle renders as four specks, so a
                    // planned payment is a hollow ring instead: still
                    // "hasn't happened yet", still legible at this size.
                    background: future ? "transparent" : color,
                    border: future ? `2px solid ${color}` : "none",
                  }}
                />
                <span
                  style={{
                    flex: 1,
                    minWidth: 0,
                    fontSize: 14,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {r.name}
                </span>
                {r.auto && (
                  <span
                    className="es-mono"
                    style={{ fontSize: 11, letterSpacing: ".6px", color: "var(--ink-4)", flex: "none" }}
                  >
                    {future ? "AUTO-LOGS" : "↻ AUTO"}
                  </span>
                )}
                <span
                  className="es-mono"
                  style={{
                    fontSize: 14,
                    flex: "none",
                    color: future ? "var(--ink-3)" : "var(--ink)",
                  }}
                >
                  {future ? "" : "−"}
                  {formatCurrency(r.amount)}
                </span>
              </button>
            );
          })
        )}
        </div>
      </div>
    </section>
  );
}
