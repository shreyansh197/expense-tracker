"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { getAllCategories } from "@/lib/categories";
import { homeColor } from "@/components/home/palette";
import { FREQUENCY_LABEL, committedPerMonth, isFloating, nextOccurrence, schedule } from "@/lib/recurring";
import type { CategoryId, CategoryMeta, RecurringExpense, RecurringFrequency } from "@/types";
import { SubScreen } from "./SubScreen";
import { withTombstone } from "@/lib/settingsRepair";
import { useAllExpenses } from "@/hooks/useAllExpenses";
import "@/components/paper/folds.css";
import { recurringYear } from "@/lib/recurringYear";
import { ActionRow, AmountField, Btn, Field, Group, Note, Said, Segmented, Sheet, SheetActions, Stat } from "./parts";

const FREQUENCIES: RecurringFrequency[] = ["monthly", "weekly", "bi-weekly", "quarterly", "annual"];
const SHORT: Record<RecurringFrequency, string> = { monthly: "MONTH", weekly: "WEEK", "bi-weekly": "2 WK", quarterly: "3 MO", annual: "YEAR" };
const MAX_AMOUNT = 10_000_000;
const MAX_REMARK = 255;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shortDate(d: Date, now = new Date()): string {
  const days = Math.round(
    (new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) / 86_400_000,
  );
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days < 7) return `In ${days} days`;
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ""}`;
}

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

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
    void updateSettings({ recurringExpenses: exists ? rules.map((r) => (r.id === next.id ? next : r)) : [...rules, next] });
    setEditing(null);
    setSaid(exists ? `Saved ${next.remark}.` : `Added ${next.remark}.`);
  };

  const remove = (id: string) => {
    const gone = rules.find((r) => r.id === id);
    // Its past entries still point to it; the tombstone stops repair
    // bringing it back, on this phone or any other.
    void updateSettings({
      recurringExpenses: rules.filter((r) => r.id !== id),
      dismissedRecurringSuggestions: withTombstone(settings.dismissedRecurringSuggestions, "recurring", id),
    });
    setEditing(null);
    setSaid(gone ? `Removed ${gone.remark}.` : null);
  };

  return (
    <SubScreen title="Recurring">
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
                  / {SHORT[r.frequency ?? "monthly"]}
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

export function AddMark() {
  return (
    <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 7, border: "1.5px dashed var(--ink-4)", display: "grid", placeItems: "center", marginLeft: -6, flex: "none" }}>
      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M6 1.5v9M1.5 6h9" />
      </svg>
    </span>
  );
}

function RuleForm({
  rule,
  categories,
  onSave,
  onCancel,
  onDelete,
}: {
  rule: RecurringExpense | null;
  categories: CategoryMeta[];
  onSave: (r: RecurringExpense) => void;
  onCancel: () => void;
  onDelete: (id: string) => void;
}) {
  const { symbol } = useCurrency();
  const startNext = rule ? (nextOccurrence(rule) ?? new Date()) : new Date();

  const [remark, setRemark] = useState(rule?.remark ?? "");
  const [amount, setAmount] = useState(rule ? String(rule.amount) : "");
  const [category, setCategory] = useState<CategoryId>(rule?.category ?? categories[0]?.id ?? "miscellaneous");
  const [frequency, setFrequency] = useState<RecurringFrequency>(rule?.frequency ?? "monthly");
  const [day, setDay] = useState(String(rule?.day ?? new Date().getDate()));
  const [date, setDate] = useState(isoDate(startNext));
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  // The chosen category can sit past the edge of the strip; bring it into
  // view on open, or the form looks as if nothing were chosen.
  useEffect(() => {
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.offsetWidth / 2;
  }, []);

  const fail = (message: string): null => {
    setError(message);
    return null;
  };

  const build = (active: boolean): RecurringExpense | null => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return fail("Enter how much it is.");
    if (value > MAX_AMOUNT) return fail("That is more than one entry can hold.");
    let when: { day: number } | { date: Date };
    if (frequency === "monthly") {
      const d = Number(day);
      if (!Number.isInteger(d) || d < 1 || d > 31) return fail("Pick a day between 1 and 31.");
      when = { day: d };
    } else {
      const [y, m, dd] = date.split("-").map(Number);
      const picked = new Date(y, (m ?? 1) - 1, dd ?? 1);
      if (!y || Number.isNaN(picked.getTime())) return fail("Pick the date of the next one.");
      when = { date: picked };
    }
    const label = categories.find((c) => c.id === category)?.label ?? category;
    return {
      id: rule?.id ?? crypto.randomUUID(),
      category,
      amount: value,
      remark: remark.trim().slice(0, MAX_REMARK) || label,
      frequency,
      active,
      ...schedule(frequency, when, rule?.frequency === "monthly" ? rule.createdAt : undefined),
    };
  };

  const chip = (on: boolean) => ({
    height: 32,
    padding: "0 11px",
    borderRadius: 9,
    fontSize: 12.5,
    fontWeight: 600,
    fontFamily: "inherit",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    border: `1px solid ${on ? "var(--ink)" : "var(--rule)"}`,
    background: on ? "var(--ink)" : "transparent",
    color: on ? "var(--paper)" : "var(--ink-2)",
    transition: "background .18s, color .18s, border-color .18s",
  });

  return (
    <>
      <AmountField label="How much" symbol={symbol} value={amount} onChange={setAmount} autoFocus={!rule} />
      <Field label="What is it" value={remark} onChange={setRemark} placeholder="Rent, Netflix, SIP…" maxLength={MAX_REMARK} />

      <span className="es-grp" style={{ display: "block", margin: "16px 0 8px" }}>
        Category
      </span>
      <div ref={strip} className="es-scroll" data-no-month-swipe="" style={{ scrollBehavior: "smooth",  display: "flex", gap: 6, overflowX: "auto", margin: "0 -20px", padding: "0 20px 4px", scrollbarWidth: "none" }}>
        {categories.map((c) => (
          <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)} style={{ ...chip(category === c.id), flex: "none" }}>
            <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: homeColor(c.id, c) }} />
            {c.label}
          </button>
        ))}
      </div>

      <span className="es-grp" style={{ display: "block", margin: "16px 0 8px" }}>
        Every
      </span>
      <Segmented
        label="How often"
        value={frequency}
        onPick={setFrequency}
        options={FREQUENCIES.map((f) => ({ value: f, label: SHORT[f] }))}
      />

      {frequency === "monthly" ? (
        <Field label="On day" value={day} onChange={(v) => setDay(v.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" mono />
      ) : (
        <Field label="Next one on" value={date} onChange={setDate} type="date" />
      )}
      <Note>
        {
          {
            monthly: "A 31st lands on the last day of shorter months.",
            weekly: "Then every week from that date.",
            "bi-weekly": "Then every 2 weeks from that date.",
            quarterly: "Then every 3 months, same day.",
            annual: "Then every year, same date.",
          }[frequency]
        }
      </Note>

      {error && <Said tone="err">{error}</Said>}

      <SheetActions>
        <Btn
          kind="ink"
          style={{ flex: 1 }}
          onClick={() => {
            const r = build(rule?.active ?? true);
            if (r) onSave(r);
          }}
        >
          {rule ? "Save" : "Add"}
        </Btn>
        {rule ? (
          <Btn kind={armed ? "danger" : "quiet"} label={armed ? `Confirm delete ${rule.remark}` : `Delete ${rule.remark}`} onClick={() => (armed ? onDelete(rule.id) : setArmed(true))}>
            {armed ? "Sure? Delete" : "Delete"}
          </Btn>
        ) : (
          <Btn onClick={onCancel}>Cancel</Btn>
        )}
      </SheetActions>
      {rule && armed && <Note style={{ textAlign: "right" }}>Tap again to delete. Entries it already logged stay.</Note>}

      {rule && (
        <div style={{ marginTop: 18, borderTop: "1px dashed var(--rule-2)", paddingTop: 4 }}>
          <ActionRow
            arrow={false}
            label={rule.active ? "Pause it" : "Resume it"}
            sub={rule.active ? "Stops logging until you resume it" : undefined}
            onClick={() => {
              const r = build(!rule.active);
              if (r) onSave(r);
            }}
          />
        </div>
      )}
    </>
  );
}
