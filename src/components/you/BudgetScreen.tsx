"use client";

import { useEffect, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { db } from "@/lib/db";
import { addMoney } from "@/lib/money";
import { SubScreen } from "./SubScreen";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHOWN = 7;

/**
 * The budget.
 *
 * The old screen had two arrows and one month at a time, so you could not
 * see what you had been setting or whether it ever held. This is a list:
 * what each month was given, what it actually took, grey where the
 * default was showing through and red where the month went over.
 */
export function BudgetScreen() {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency, symbol } = useCurrency();
  const [draft, setDraft] = useState(String(settings.salary ?? 0));

  useEffect(() => setDraft(String(settings.salary ?? 0)), [settings.salary]);

  const wid = getActiveWorkspaceId();
  const totals = useDexieQuery(
    async () => {
      if (!wid) return {} as Record<string, number>;
      const rows = await db.expenses.where("workspaceId").equals(wid).toArray();
      const by: Record<string, number> = {};
      for (const r of rows) {
        if (r.deletedAt) continue;
        const key = `${r.year}-${String(r.month).padStart(2, "0")}`;
        by[key] = addMoney(by[key] ?? 0, r.amount);
      }
      return by;
    },
    [wid],
    {} as Record<string, number>,
  );

  const budgets = settings.monthlyBudgets ?? {};
  const now = new Date();
  const rows = Array.from({ length: SHOWN }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const set = budgets[key];
    const spent = totals[key] ?? 0;
    const against = set ?? settings.salary;
    return {
      key,
      label: MONTHS[d.getMonth()],
      current: i === 0,
      set,
      spent,
      over: against > 0 && spent > against,
      against,
    };
  });

  const saveDefault = () => {
    const v = Number(draft);
    if (!Number.isFinite(v) || v <= 0) return;
    void updateSettings({ salary: v });
  };

  const setMonth = (key: string, value: number | null) => {
    const next = { ...budgets };
    if (value === null || !Number.isFinite(value) || value <= 0) delete next[key];
    else next[key] = value;
    void updateSettings({ monthlyBudgets: next });
  };

  return (
    <SubScreen title="The budget">
      <section>
        <div className="es-perf" />
        <div style={{ background: "var(--card)", padding: "14px 16px", borderRadius: "0 0 6px 6px" }}>
          <p className="es-grp" style={{ margin: 0 }}>
            Default, every month
          </p>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 4,
              borderBottom: "2px solid var(--ink)",
              paddingBottom: 7,
              marginTop: 6,
            }}
          >
            <span className="es-display" style={{ fontSize: 34 }}>
              {symbol}
            </span>
            <input
              inputMode="numeric"
              value={draft}
              onChange={(e) => setDraft(e.target.value.replace(/[^\d]/g, ""))}
              onBlur={saveDefault}
              aria-label="Default monthly budget"
              className="es-display"
              style={{
                flex: 1,
                minWidth: 0,
                border: "none",
                background: "none",
                outline: "none",
                fontSize: 34,
                color: "var(--ink)",
                padding: 0,
              }}
            />
          </div>
          <p style={{ fontSize: 12.5, lineHeight: 1.45, color: "var(--ink-3)", margin: "10px 0 0" }}>
            Used for any month you have not given a figure of its own. Change it and every unset
            month moves with it, past ones included.
          </p>
        </div>
      </section>

      <section>
        <div className="es-perf" />
        <div style={{ background: "var(--card)", padding: "13px 16px 8px", borderRadius: "0 0 6px 6px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <p className="es-grp" style={{ margin: 0 }}>
              Month by month
            </p>
            <p className="es-grp" style={{ margin: 0 }}>
              Set · Spent
            </p>
          </div>
          {rows.map((r) => (
            <div
              key={r.key}
              style={{
                display: "flex",
                alignItems: "center",
                minHeight: 46,
                borderTop: "1px dashed var(--rule-2)",
                fontSize: 14,
                gap: 10,
              }}
            >
              <span style={{ flex: 1 }}>
                {r.label}
                {r.current && (
                  <span className="es-mono" style={{ marginLeft: 6, fontSize: 10, letterSpacing: "1.2px", color: "var(--ink-4)" }}>
                    NOW
                  </span>
                )}
              </span>
              <button
                type="button"
                className="es-btn es-mono"
                onClick={() => {
                  const typed = window.prompt(`Budget for ${r.label}`, String(r.set ?? ""));
                  if (typed === null) return;
                  setMonth(r.key, typed.trim() === "" ? null : Number(typed.replace(/[^\d]/g, "")));
                }}
                style={{
                  width: 86,
                  textAlign: "right",
                  fontSize: 14,
                  // Grey is the default showing through; ink is a figure
                  // somebody chose.
                  color: r.set === undefined ? "var(--ink-4)" : "var(--ink)",
                  fontWeight: r.set === undefined ? 400 : 600,
                  background: "none",
                }}
              >
                {formatCurrency(r.against)}
              </button>
              <span
                className="es-mono"
                style={{ width: 86, textAlign: "right", fontSize: 14, color: r.over ? "var(--over)" : "var(--ink)" }}
              >
                {formatCurrency(r.spent)}
              </span>
            </div>
          ))}
        </div>
      </section>

      <p style={{ fontSize: 11.5, lineHeight: 1.5, color: "var(--ink-4)", margin: "0 4px" }}>
        Grey is the default showing through. Red is a month that went over what it was given. Tap a
        figure to give that month one of its own, or clear it to fall back to the default.
      </p>
    </SubScreen>
  );
}
