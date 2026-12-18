"use client";

import { useMemo } from "react";
import type { Expense } from "@/types";
import type { HomeLedger } from "./useHomeLedger";

/**
 * "Log again" on an iPad: the three most recent different things you
 * logged, each one tap away from being logged again today — the daily
 * chai, the metro, the milk. Same amount, same category, same name; the
 * receipt above picks it up at once.
 *
 * The phone keeps its row of category tickets under the thumb; on an
 * iPad the plus on the standing dock opens the full form with every
 * category, so this row is only for repeats.
 */
export function LogAgain({
  ledger,
  onRepeat,
  formatCurrency,
}: {
  ledger: HomeLedger;
  onRepeat: (expense: Expense) => void;
  formatCurrency: (n: number) => string;
}) {
  const { expenses, colors, categoryName } = ledger;
  const recent = useMemo(() => {
    const seen = new Set<string>();
    const out: Expense[] = [];
    const sorted = [...expenses].filter((e) => !e.deletedAt && !e.isRecurring).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
    for (const e of sorted) {
      const key = `${(e.remark || e.category).toLowerCase()}|${e.amount}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(e);
      if (out.length === 3) break;
    }
    return out;
  }, [expenses]);

  if (recent.length === 0) return null;

  return (
    <section aria-label="Log again" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <span className="es-grp" style={{ padding: "0 2px" }}>
        Log again
      </span>
      <div style={{ display: "flex", gap: 8 }}>
        {recent.map((e) => {
          const name = e.remark || categoryName(e.category);
          return (
            <button
              key={e.id}
              type="button"
              className="es-btn es-press"
              onClick={() => onRepeat(e)}
              aria-label={`Log ${name}, ${formatCurrency(e.amount)}, again today`}
              style={{
                flex: 1,
                minWidth: 0,
                minHeight: 58,
                padding: "6px 10px",
                borderRadius: 14,
                border: "1px solid var(--edge)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                fontSize: 14,
                fontWeight: 500,
              }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, flex: "none", background: colors[e.category] ?? "var(--ink-3)" }} />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
              </span>
              <span className="es-mono" style={{ fontSize: 12.5, color: "var(--ink-3)", flex: "none" }}>
                {formatCurrency(e.amount)}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
