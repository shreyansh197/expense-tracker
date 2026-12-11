"use client";

import { useMemo } from "react";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { db } from "@/lib/db";
import { addMoney } from "@/lib/money";
import { useUIStore } from "@/stores/uiStore";

interface Hit {
  month: number;
  year: number;
  count: number;
  total: number;
}

/** The search to carry into the month being jumped to. */
let carried = "";
/** Read once by the list that opens next, then forgotten. */
export function takeCarriedSearch(): string {
  const q = carried;
  carried = "";
  return q;
}

/** True when an entry matches what was typed: its note, category or amount. */
export function entryMatches(
  e: { remark?: string | null; category: string; amount: number },
  q: string,
  categoryName: (id: string) => string,
): boolean {
  return (
    (e.remark ?? "").toLowerCase().includes(q) ||
    categoryName(e.category).toLowerCase().includes(q) ||
    String(e.amount).includes(q)
  );
}

/**
 * The same search, in every other month.
 *
 * Search on the Month screen used to stop at the month's edge, so "did I
 * pay the plumber?" meant paging back month by month. This lists the
 * months that hold a match, newest first; tapping one goes there with the
 * search still typed, where the entries can be opened, repeated or deleted
 * like any others.
 */
export function OtherMonths({
  query,
  month,
  year,
  categoryName,
  formatCurrency,
}: {
  query: string;
  month: number;
  year: number;
  categoryName: (id: string) => string;
  formatCurrency: (n: number) => string;
}) {
  const q = query.trim().toLowerCase();
  const wid = getActiveWorkspaceId();
  const setMonth = useUIStore((s) => s.setMonth);

  const hits = useDexieQuery(
    async () => {
      if (!wid || q.length < 2) return [] as Hit[];
      const by = new Map<string, Hit>();
      await db.expenses
        .where("workspaceId")
        .equals(wid)
        .each((e) => {
          if (e.deletedAt || (e.month === month && e.year === year)) return;
          if (!entryMatches(e, q, categoryName)) return;
          const key = `${e.year}-${e.month}`;
          const h = by.get(key) ?? { month: e.month, year: e.year, count: 0, total: 0 };
          h.count += 1;
          h.total = addMoney(h.total, e.amount);
          by.set(key, h);
        });
      return [...by.values()].sort((a, b) => b.year - a.year || b.month - a.month);
    },
    [wid, q, month, year],
    [] as Hit[],
  );

  const shown = useMemo(() => hits.slice(0, 24), [hits]);
  if (q.length < 2 || shown.length === 0) return null;

  return (
    <section className="es-pad" aria-label="Matches in other months" style={{ marginTop: 22 }}>
      <p className="es-mono" style={{ fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-3)", margin: "0 0 4px" }}>
        IN OTHER MONTHS
      </p>
      {shown.map((h) => {
        const label = new Date(h.year, h.month - 1, 1).toLocaleString("en", { month: "long", year: "numeric" });
        return (
          <button
            key={`${h.year}-${h.month}`}
            type="button"
            className="es-srow"
            onClick={() => {
              carried = query;
              setMonth(h.month, h.year);
              window.scrollTo({ top: 0 });
            }}
            aria-label={`${label}, ${h.count} ${h.count === 1 ? "match" : "matches"}, ${formatCurrency(h.total)}`}
            style={{ width: "100%" }}
          >
            <span style={{ flex: 1, textAlign: "left" }}>
              <span style={{ display: "block", fontSize: 14.5 }}>{label}</span>
              <span style={{ display: "block", fontSize: 11.5, color: "var(--ink-3)", marginTop: 1 }}>
                {h.count} {h.count === 1 ? "match" : "matches"}
              </span>
            </span>
            <span className="es-mono" style={{ fontSize: 13 }}>
              {formatCurrency(h.total)}
            </span>
            <span className="es-arr" aria-hidden="true">
              →
            </span>
          </button>
        );
      })}
    </section>
  );
}
