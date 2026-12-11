"use client";

import Link from "next/link";
import { useMonthLedger } from "@/components/month/useMonthLedger";
import { MonthHill } from "@/components/month/MonthHill";

/**
 * The month at a glance, beside Today, on the widest iPads (1300pt and
 * up): the hill in small, where it is heading, and the three categories
 * taking the most — so Today and Month sit side by side without a tap.
 * Tapping it opens Month.
 */
export function MonthPeek({ formatCurrency }: { formatCurrency: (n: number) => string }) {
  const ledger = useMonthLedger();
  const { forecast, budget, categories, colors, categoryName } = ledger;
  const over = budget > 0 && forecast.projected > budget;
  const top = categories.slice(0, 3);

  return (
    <aside aria-label="The month at a glance" className="es-peek es-fade" style={{ animationDelay: ".16s" }}>
      <Link href="/analytics" className="es-peek-card" aria-label={`${ledger.label}: open Month`}>
        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <span className="es-grp">{ledger.label.split(" ")[0]}</span>
          <span className="es-arr" aria-hidden="true">
            →
          </span>
        </span>
        <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <span className="es-grp" style={{ fontSize: 11 }}>
            Spent
          </span>
          <span className="es-mono" style={{ fontSize: 19, fontWeight: 600 }}>
            {formatCurrency(forecast.spent)}
          </span>
        </span>
        <MonthHill ledger={ledger} formatCurrency={formatCurrency} compact />
        {forecast.remainingDays > 0 && (
          <span style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span className="es-grp" style={{ fontSize: 11 }}>
              Heading for
            </span>
            <span className="es-display" style={{ fontSize: 24, lineHeight: 1, color: over ? "var(--over)" : "var(--ink)" }}>
              {formatCurrency(Math.round(forecast.projected))}
            </span>
            {budget > 0 && (
              <span className="es-mono" style={{ fontSize: 11, color: over ? "var(--over)" : "var(--ink-3)" }}>
                {over ? "over" : "under"} the {formatCurrency(budget)} budget
              </span>
            )}
          </span>
        )}
        {top.length > 0 && (
          <span style={{ display: "flex", flexDirection: "column", gap: 8, borderTop: "1px dashed var(--rule)", paddingTop: 12 }}>
            {top.map((c) => (
              <span key={c.category} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <span style={{ width: 8, height: 8, borderRadius: 4, background: colors[c.category], flex: "none" }} />
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{categoryName(c.category)}</span>
                <span className="es-mono" style={{ fontSize: 12 }}>
                  {Math.round(c.share * 100)}%
                </span>
              </span>
            ))}
          </span>
        )}
      </Link>
    </aside>
  );
}
