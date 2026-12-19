"use client";

import { useEffect, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { db } from "@/lib/db";
import { addMoney, typedAmount } from "@/lib/money";
import { FIRST_QUESTION, INCOME_EXAMPLE, ordinalDay, planStartMonth, readStartMarker, resolveMonthGiven, withoutStartMarker } from "@/lib/onboarding";
import type { IDBExpense } from "@/lib/db";
import { _getSnapshot as getSettingsSnapshot } from "@/hooks/settingsStore";
import { SubScreen } from "./SubScreen";
import { AmountField, Btn, ControlRow, Group, Note, Sheet, SheetActions, Slip, Switch } from "./parts";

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
/** One money column: aligned at normal sizes, never broken mid-figure, never clipped. */
const FIGURE = {
  minWidth: 84,
  textAlign: "right",
  fontSize: 13.5,
  whiteSpace: "nowrap",
  fontVariantNumeric: "tabular-nums",
} as const;

export function BudgetScreen() {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency, symbol } = useCurrency();
  const [draft, setDraft] = useState(settings.salary > 0 ? String(settings.salary) : "");
  const [editKey, setEditKey] = useState<string | null>(null);
  const [monthDraft, setMonthDraft] = useState("");

  useEffect(() => setDraft(settings.salary > 0 ? String(settings.salary) : ""), [settings.salary]);

  const wid = getActiveWorkspaceId();
  const { totals, live } = useDexieQuery(
    async () => {
      if (!wid) return { totals: {} as Record<string, number>, live: [] as IDBExpense[] };
      const rows = await db.expenses.where("workspaceId").equals(wid).toArray();
      const by: Record<string, number> = {};
      const live: IDBExpense[] = [];
      for (const r of rows) {
        if (r.deletedAt) continue;
        live.push(r);
        const key = `${r.year}-${String(r.month).padStart(2, "0")}`;
        by[key] = addMoney(by[key] ?? 0, r.amount);
      }
      return { totals: by, live };
    },
    [wid],
    { totals: {} as Record<string, number>, live: [] as IDBExpense[] },
  );

  const budgets = settings.monthlyBudgets ?? {};
  const rollover = settings.rolloverEnabled ?? false;
  const now = new Date();
  const rows = Array.from({ length: SHOWN }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const set = budgets[key];
    const spent = totals[key] ?? 0;
    // What the month is judged against, as every other screen resolves it (the
    // start month's days before sign-up counted once), before carry-over.
    // `set` stays the figure saved for the month: the one the sheet edits.
    const against = resolveMonthGiven(settings, d.getMonth() + 1, d.getFullYear(), live);
    return {
      key,
      label: MONTHS[d.getMonth()],
      full: `${MONTHS[d.getMonth()]} ${d.getFullYear()}`,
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
    // In the month the app started from today, the estimate follows what comes in.
    void updateSettings({ salary: v, ...planStartMonth(getSettingsSnapshot(), { salary: v }, new Date()) });
  };

  const setMonth = (key: string, value: number | null) => {
    const next = { ...budgets };
    if (value === null || !Number.isFinite(value) || value <= 0) delete next[key];
    else next[key] = value;
    // A figure set by hand replaces the even-share estimate for that month.
    const marker = readStartMarker(settings.dismissedRecurringSuggestions);
    void updateSettings({
      monthlyBudgets: next,
      ...(marker && marker.key === key ? { dismissedRecurringSuggestions: withoutStartMarker(settings.dismissedRecurringSuggestions) } : {}),
    });
  };
  const startMarkerNow = readStartMarker(settings.dismissedRecurringSuggestions);

  const editingRow = rows.find((r) => r.key === editKey) ?? null;

  return (
    <SubScreen title="What comes in">
      <Slip label="Every month">
        <div style={{ display: "flex", alignItems: "baseline", gap: 4, borderBottom: "2px solid var(--ink)", paddingBottom: 6, marginTop: 4 }}>
          <span className="es-display" style={{ fontSize: draft.length > 9 ? 36 : 54 }}>
            {symbol}
          </span>
          <input
            inputMode="decimal"
            value={draft}
            onChange={(e) => setDraft(typedAmount(e.target.value))}
            onBlur={saveDefault}
            onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
            aria-label={FIRST_QUESTION.aria}
            placeholder={INCOME_EXAMPLE[settings.currency || "INR"] ?? INCOME_EXAMPLE.INR}
            className={`es-display ${draft.length > 9 ? "es-fs-hero-s" : "es-fs-hero"}`}
            style={{ flex: 1, minWidth: 0, border: "none", background: "none", outline: "none", fontSize: draft.length > 9 ? 36 : 54, color: "var(--ink)", padding: 0 }}
          />
        </div>
        <Note>What comes in each month. EMI, SIP and rent come off it. A month can have its own figure below.</Note>
      </Slip>

      <Group label="Month by month" aside="Given · Spent">
        {rows.map((r) => {
          const pct = r.against > 0 ? Math.min(100, (100 * r.spent) / r.against) : 0;
          return (
            <button
              key={r.key}
              type="button"
              className="es-srow"
              onClick={() => {
                setMonthDraft(r.set !== undefined ? String(r.set) : "");
                setEditKey(r.key);
              }}
              style={{ flexDirection: "column", alignItems: "stretch", gap: 7, padding: "11px 0" }}
            >
              {/* The figures sit beside the month while they fit and drop to a
                  line of their own, right-aligned, when they don't — so a
                  ₹10,00,00,000 budget never runs into its own spent figure. */}
              <span style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", columnGap: 12, rowGap: 3 }}>
                <span style={{ flex: "1 0 auto", fontSize: 14.5 }}>
                  {r.label}
                  {r.current && (
                    <span className="es-mono" style={{ marginLeft: 7, fontSize: 11, letterSpacing: "1.2px", color: "var(--ink-4)" }}>
                      NOW
                    </span>
                  )}
                </span>
                <span style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", columnGap: 16, rowGap: 2, marginLeft: "auto", maxWidth: "100%" }}>
                  {/* Grey is the default showing through; ink is a figure somebody chose. */}
                  <span className="es-mono" style={{ ...FIGURE, color: r.set === undefined ? "var(--ink-4)" : "var(--ink)", fontWeight: r.set === undefined ? 400 : 600 }}>
                    <span className="es-sr-only">Given </span>
                    {formatCurrency(r.against)}
                  </span>
                  <span className="es-mono" style={{ ...FIGURE, color: r.over ? "var(--over)" : "var(--ink)" }}>
                    <span className="es-sr-only">, spent </span>
                    {formatCurrency(r.spent)}
                  </span>
                </span>
              </span>
              <span aria-hidden="true" style={{ display: "block", height: 2, background: "var(--rule-2)", borderRadius: 1 }}>
                <span style={{ display: "block", height: 2, width: `${pct}%`, borderRadius: 1, background: r.over ? "var(--over)" : "var(--ink-3)", transition: "width .6s cubic-bezier(.22,1,.36,1)" }} />
              </span>
            </button>
          );
        })}
      </Group>
      <Note style={{ padding: "0 4px", margin: "-6px 0 0" }}>Tap a month to give it its own figure. Grey is the default; red went over.</Note>

      <Group>
        {/* Rollover was a section of the old screen. It is still live in the
            budget every other screen reads, so it has to stay reachable. */}
        <ControlRow label="Carry over what is left" sub={rollover ? "Home adds last month's leftover" : "Each month starts at its own figure"}>
          <Switch on={rollover} label="Carry over unspent budget" onToggle={() => void updateSettings({ rolloverEnabled: !rollover })} />
        </ControlRow>
      </Group>

      <Sheet open={editingRow !== null} onClose={() => setEditKey(null)} title={editingRow ? editingRow.full : ""}>
        {editingRow && (
          <>
            <AmountField
              label="Budget for this month"
              symbol={symbol}
              value={monthDraft}
              onChange={setMonthDraft}
              placeholder={String(settings.salary ?? 0)}
              autoFocus
              onEnter={() => {
                setMonth(editingRow.key, monthDraft ? Number(monthDraft) : null);
                setEditKey(null);
              }}
            />
            <Note>
              Spent {formatCurrency(editingRow.spent)} so far. Empty uses the default, {formatCurrency(settings.salary ?? 0)}.
            </Note>
            {startMarkerNow && startMarkerNow.key === editingRow.key && (
              <Note>
                {editingRow.full.split(" ")[0]} started on the {ordinalDay(startMarkerNow.date.getDate())} for you, so the days before are an even-share guess. Type what was really there to replace it.
              </Note>
            )}
            {editingRow.set !== undefined && editingRow.against !== editingRow.set && (
              <Note>
                The figure saved for {editingRow.full.split(" ")[0]} is {formatCurrency(editingRow.set)}. Spending is judged against{" "}
                {formatCurrency(editingRow.against)}: that figure, adjusted for the days before you started.
              </Note>
            )}
            <SheetActions>
              <Btn
                kind="ink"
                style={{ flex: 1 }}
                onClick={() => {
                  setMonth(editingRow.key, monthDraft ? Number(monthDraft) : null);
                  setEditKey(null);
                }}
              >
                Save
              </Btn>
              {editingRow.set !== undefined && (
                <Btn
                  onClick={() => {
                    setMonth(editingRow.key, null);
                    setEditKey(null);
                  }}
                >
                  Use default
                </Btn>
              )}
            </SheetActions>
          </>
        )}
      </Sheet>
    </SubScreen>
  );
}
