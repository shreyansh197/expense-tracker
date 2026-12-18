"use client";

import { useMemo, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { getAllCategories } from "@/lib/categories";
import { homeColor } from "@/components/home/palette";
import { FREQUENCY_LABEL, FREQUENCY_SHORT, committedPerMonth, isFloating, nextOccurrence, shortDate } from "@/lib/recurring";
import type { RecurringExpense } from "@/types";
import { SubScreen } from "./SubScreen";
import { withTombstone } from "@/lib/settingsRepair";
import { planStartMonth } from "@/lib/onboarding";
import { _getSnapshot as getSettingsSnapshot } from "@/hooks/settingsStore";
import { useAllExpenses } from "@/hooks/useAllExpenses";
import "@/components/paper/folds.css";
import { recurringYear } from "@/lib/recurringYear";
import { ActionRow, Group, Said, Sheet, Stat } from "./parts";
import { AddMark, RuleForm } from "./RuleForm";

/**
 * Repeating payments: rent, SIPs, subscriptions — the money spoken for
 * before the month starts. The page opens on what they add up to, then the
 * list in the order they next land.
 */
export function RecurringScreen() {
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const rules = useMemo(() => settings.recurringExpenses ?? [], [settings.recurringExpenses]);
  const categories = getAllCategories(settings.customCategories, settings.hiddenDefaults);
  const meta = (id: string) => categories.find((c) => c.id === id);

  const [editing, setEditing] = useState<RecurringExpense | "new" | null>(null);
  const [said, setSaid] = useState<string | null>(null);

  const committed = committedPerMonth(rules);

  // A year of each rule, and any price rise read from what it actually
  // logged over the last thirteen months.
  const all = useAllExpenses();
  const yearView = useMemo(() => {
    const now = new Date();
    const from = now.getFullYear() * 12 + now.getMonth() + 1 - 13;
    const recent = (all ?? []).filter((e) => e.recurringId && e.year * 12 + e.month > from);
    return recurringYear(rules, recent);
  }, [all, rules]);
  const yearOf = (id: string) => yearView.rows.find((r) => r.rule.id === id);
  const monthLong = (m: number) => new Date(2000, m - 1, 1).toLocaleString("en", { month: "long" });
  // The line that makes the case: the cheapest-looking monthly rule, a year at a time.
  const shrug = yearView.rows.filter((r) => r.rule.frequency === "monthly").sort((a, b) => a.perYear - b.perYear)[0];
  const active = rules.filter((r) => r.active);
  const floating = active.filter(isFloating);
  const sorted = [...rules].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    return (nextOccurrence(a)?.getTime() ?? Infinity) - (nextOccurrence(b)?.getTime() ?? Infinity);
  });

  const open = (r: RecurringExpense | "new") => {
    setSaid(null);
    setEditing(r);
  };

  const save = (next: RecurringExpense) => {
    const exists = rules.some((r) => r.id === next.id);
    const recurringExpenses = exists ? rules.map((r) => (r.id === next.id ? next : r)) : [...rules, next];
    // In the month the app started from today, the estimate follows the fixed costs.
    void updateSettings({ recurringExpenses, ...planStartMonth(getSettingsSnapshot(), { recurringExpenses }, new Date()) });
    setEditing(null);
    setSaid(exists ? `Saved ${next.remark}.` : `Added ${next.remark}.`);
  };

  const remove = (id: string) => {
    const gone = rules.find((r) => r.id === id);
    // Its past entries still point to it; the tombstone stops repair
    // bringing it back, on this phone or any other.
    const recurringExpenses = rules.filter((r) => r.id !== id);
    const plan = planStartMonth(getSettingsSnapshot(), { recurringExpenses }, new Date());
    void updateSettings({
      recurringExpenses,
      ...plan,
      dismissedRecurringSuggestions: withTombstone(plan.dismissedRecurringSuggestions ?? settings.dismissedRecurringSuggestions, "recurring", id),
    });
    setEditing(null);
    setSaid(gone ? `Removed ${gone.remark}.` : null);
  };

  return (
    <SubScreen title="Repeating">
      <Stat
        label="A month, spoken for"
        value={formatCurrency(committed)}
        caption={active.length ? `${active.length} active · yearly ones count a twelfth` : "Nothing repeating yet"}
      />

      {active.length > 0 && (
        <div>
          <div className="es-tear-top" />
          <div style={{ background: "var(--card)", padding: "10px 16px 14px" }}>
            <p style={{ margin: 0, display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 10 }}>
              <span className="es-display" style={{ fontSize: 30, letterSpacing: "-0.8px" }}>{formatCurrency(Math.round(yearView.perYear))}</span>
              <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>A YEAR</span>
            </p>
            {yearView.risen > 0 ? (
              <p style={{ margin: "8px 0 0", fontSize: 14, lineHeight: 1.45, color: "var(--over)" }}>
                {yearView.risen === 1 ? "One of these" : `${yearView.risen === 2 ? "Two" : yearView.risen} of these`} went up without asking.{" "}
                {formatCurrency(Math.round(yearView.riseCostPerYear))} more a year than before.
              </p>
            ) : (
              <p style={{ margin: "8px 0 0", fontSize: 14, color: "var(--ink-3)" }}>No price has gone up in the last year.</p>
            )}
            {shrug && shrug.perMonth < committed / 4 && (
              <p style={{ margin: "8px 0 0", fontSize: 13, color: "var(--ink-3)", fontStyle: "italic" }}>
                {formatCurrency(Math.round(shrug.rule.amount))} a month is a shrug. {formatCurrency(Math.round(shrug.perYear))} a year is a decision.
              </p>
            )}
          </div>
          <div className="es-tear-bottom" />
        </div>
      )}


      {floating.length > 0 && (
        <Group label="Needs a date">
          {floating.map((r) => (
            <ActionRow
              key={r.id}
              tone="danger"
              label={r.remark}
              sub={`${FREQUENCY_LABEL[r.frequency]}, but logging every month`}
              value="Set date"
              onClick={() => open(r)}
            />
          ))}
        </Group>
      )}

      <Group label="Repeating" aside={rules.length ? String(rules.length) : undefined}>
        {sorted.map((r) => {
          const next = nextOccurrence(r);
          const m = meta(r.category);
          const lost = r.active && isFloating(r);
          return (
            <button key={r.id} type="button" className="es-srow" onClick={() => open(r)} style={{ gap: 11, padding: "10px 0", color: r.active ? undefined : "var(--ink-4)" }}>
              <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, flex: "none", background: r.active ? homeColor(r.category, m) : "transparent", boxShadow: r.active ? "none" : "inset 0 0 0 1.5px var(--ink-4)" }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 14.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.remark || m?.label}</span>
                <span style={{ display: "block", fontSize: 11.5, marginTop: 1, color: lost ? "var(--over)" : "var(--ink-3)" }}>
                  {!r.active ? "Paused" : lost ? "No date set" : next ? shortDate(next) : "—"}
                  {r.active && yearOf(r.id) && <> · {formatCurrency(Math.round(yearOf(r.id)!.perYear))} a year</>}
                  {r.active && yearOf(r.id)?.rise && (
                    <span style={{ color: "var(--over)" }}>
                      {" "}· up {yearOf(r.id)!.rise!.pct}% in {monthLong(yearOf(r.id)!.rise!.month)}
                    </span>
                  )}
                </span>
              </span>
              <span style={{ textAlign: "right", flex: "none" }}>
                <span className="es-mono" style={{ display: "block", fontSize: 14 }}>
                  {formatCurrency(r.amount)}
                </span>
                <span className="es-mono" style={{ display: "block", fontSize: 11, letterSpacing: "1px", color: "var(--ink-4)", marginTop: 2 }}>
                  / {FREQUENCY_SHORT[r.frequency ?? "monthly"]}
                </span>
              </span>
            </button>
          );
        })}
        <button type="button" className="es-srow" onClick={() => open("new")} style={{ gap: 11 }}>
          <AddMark />
          <span style={{ flex: 1, fontSize: 14.5, fontWeight: 600 }}>Add a repeating payment</span>
        </button>
      </Group>

      {said && <Said tone="ok">{said}</Said>}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? "New repeating payment" : editing ? editing.remark || "Repeating payment" : ""}>
        {editing && (
          <RuleForm
            key={editing === "new" ? "new" : editing.id}
            rule={editing === "new" ? null : editing}
            categories={categories}
            onSave={save}
            onCancel={() => setEditing(null)}
            onDelete={remove}
          />
        )}
      </Sheet>
    </SubScreen>
  );
}
