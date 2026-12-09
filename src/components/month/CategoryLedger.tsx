"use client";

import { useMemo, useState } from "react";
import { subMoney } from "@/lib/money";
import type { Expense } from "@/types";
import type { MonthLedger } from "./useMonthLedger";

interface CategoryLedgerProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
  onPick: (expense: Expense, el: HTMLElement) => void;
}

const SHOWN = 3;

/** Categories shown before "show all". Nine rules is a wall; the tail is
 *  almost always a few percent each and nobody scrolls it twice. */
const TOP_N = 5;

/** Shortest a rule may be drawn. A ₹471 category against a ₹30,000 one is
 *  1.5% of the width — about five pixels, which disappears. Proportion is
 *  kept everywhere it is legible, and the exact figure sits beside it. */
const MIN_RULE_PCT = 3.5;

/**
 * Where the money went, as ruled lines.
 *
 * Home measures time and draws circles; Month measures quantity and draws
 * rules. Each category gets one, on a shared hairline baseline so every row
 * is read against the same scale, ending in a tick the way a figure is
 * ruled off on paper. The part of a category driven by a recurring rule is
 * drawn as an outline over the same line — so "₹9,500, all of it committed"
 * and "₹9,500, all of it chosen" do not look identical, which they did on
 * the old screen.
 *
 * Tapping a row opens its biggest items underneath rather than navigating
 * away, so you can answer "what was that?" without losing the page.
 */
export function CategoryLedger({ ledger, formatCurrency, onPick }: CategoryLedgerProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const full = ledger.categories;
  const rows = all ? full : full.slice(0, TOP_N);
  const hidden = full.length - rows.length;
  // Scaled against the whole month, not the visible slice, so revealing the
  // tail never rescales the rules already on screen.
  const max = useMemo(() => Math.max(...full.map((r) => r.total), 1), [full]);

  const itemsFor = (category: string) =>
    ledger.expenses
      .filter((e) => e.category === category && !e.deletedAt)
      .sort((a, b) => subMoney(b.amount, a.amount))
      .slice(0, SHOWN);

  if (full.length === 0) {
    return (
      <section aria-label="Where it went" className="es-pad" style={{ marginTop: 26 }}>
        <p style={{ margin: 0, fontSize: 14, color: "var(--ink-3)" }}>Nothing logged this month yet.</p>
      </section>
    );
  }

  return (
    <section aria-label="Where it went" className="es-pad" style={{ marginTop: 26 }}>
      <div>
        {rows.map((r, i) => {
          const isOpen = open === r.category;
          const color = ledger.colors[r.category] ?? "var(--ink)";
          const span = Math.max(MIN_RULE_PCT, (r.total / max) * 100);
          const width = `${span}%`;
          const committedWidth = r.total > 0 ? `${(r.committed / r.total) * span}%` : "0%";
          return (
            <div key={r.category} style={{ borderBottom: "1px dashed var(--rule-2)" }}>
              <button
                type="button"
                className="es-btn es-row"
                onClick={() => setOpen(isOpen ? null : r.category)}
                aria-expanded={isOpen}
                style={{ width: "100%", padding: "12px 0 14px" }}
              >
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 12 }}>
                  <span style={{ fontSize: 15, fontWeight: 600 }}>{ledger.categoryName(r.category)}</span>
                  <span style={{ display: "flex", alignItems: "baseline", gap: 8, flex: "none" }}>
                    <span
                      className="es-mono"
                      style={{ fontSize: 14, color: r.overBudget ? "var(--over)" : "var(--ink)" }}
                    >
                      {formatCurrency(r.total)}
                    </span>
                    <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-4)", width: 30, textAlign: "right" }}>
                      {Math.round(r.share * 100)}%
                    </span>
                  </span>
                </div>

                {/* The committed share is a paler segment at the start of
                    the same rule, not a dashed overlay — laying dashes over
                    the solid line read as a gap in it rather than as a part
                    of it. */}
                <div className="es-rule-track" style={{ marginTop: 9 }}>
                  <span
                    className="es-rule"
                    style={{
                      width,
                      background: r.overBudget ? "var(--over)" : color,
                      animationDelay: `${(i * 0.05).toFixed(2)}s`,
                    }}
                  />
                  {r.committed > 0 && (
                    <span
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        height: 3,
                        width: committedWidth,
                        borderRadius: "2px 0 0 2px",
                        background: "var(--paper)",
                        opacity: 0.55,
                      }}
                    />
                  )}
                  {r.budget !== null && r.budget < max && (
                    <span className="es-mark" style={{ left: `${(r.budget / max) * 100}%` }} />
                  )}
                </div>

                {(r.committed > 0 || r.overBudget) && (
                  <div style={{ display: "flex", gap: 12, marginTop: 7 }}>
                    {r.committed > 0 && (
                      <span className="es-mono" style={{ fontSize: 11, letterSpacing: ".8px", color: "var(--ink-4)" }}>
                        {r.committed === r.total
                          ? "ALL RECURRING"
                          : `${formatCurrency(r.committed)} RECURRING`}
                      </span>
                    )}
                    {r.overBudget && r.budget !== null && (
                      <span className="es-mono" style={{ fontSize: 11, letterSpacing: ".8px", color: "var(--over)" }}>
                        {formatCurrency(Math.round(subMoney(r.total, r.budget)))} OVER
                      </span>
                    )}
                  </div>
                )}
              </button>

              {isOpen && (
                <div style={{ paddingBottom: 12, animation: "es-fade-up .3s ease-out backwards" }}>
                  {itemsFor(r.category).map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className="es-btn es-row"
                      data-es-origin={`ROW-${e.id}`}
                      onClick={(ev) => onPick(e, ev.currentTarget)}
                      aria-label={`Edit ${e.remark || ledger.categoryName(e.category)}`}
                      style={{
                        display: "flex",
                        width: "100%",
                        alignItems: "center",
                        gap: 10,
                        height: 32,
                        paddingLeft: 14,
                      }}
                    >
                      <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-4)", flex: "none" }}>
                        {String(e.day).padStart(2, "0")}
                      </span>
                      <span
                        style={{
                          flex: 1,
                          minWidth: 0,
                          fontSize: 13,
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          color: "var(--ink-2)",
                        }}
                      >
                        {e.remark || ledger.categoryName(e.category)}
                      </span>
                      <span className="es-mono" style={{ fontSize: 13, flex: "none" }}>
                        {formatCurrency(e.amount)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {hidden > 0 && (
        <button
          type="button"
          className="es-btn es-press es-mono"
          onClick={() => setAll(true)}
          style={{ marginTop: 14, fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-3)" }}
        >
          + {hidden} MORE {hidden === 1 ? "CATEGORY" : "CATEGORIES"}
        </button>
      )}
    </section>
  );
}
