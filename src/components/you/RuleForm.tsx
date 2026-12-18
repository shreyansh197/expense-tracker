"use client";

import { useEffect, useId, useRef, useState } from "react";
import { MAX_REMARK_LENGTH } from "@/lib/entryLimits";
import { typedAmount } from "@/lib/money";
import { ordinalDay } from "@/lib/onboarding";
import { useCurrency } from "@/hooks/useCurrency";
import { homeColor } from "@/components/home/palette";
import { FREQUENCIES, FREQUENCY_SHORT, buildRecurringRule, isoDate, nextOccurrence } from "@/lib/recurring";
import { FIXED_SUGGESTIONS, categoryForFixed, setupRuleProblem } from "@/lib/fixedCosts";
import { CATEGORY_SUGGESTIONS, MAX_CATEGORY_NAME } from "@/lib/categories";
import type { CategoryId, CategoryMeta, RecurringExpense, RecurringFrequency } from "@/types";
import { ActionRow, AmountField, Btn, Field, Note, Said, Segmented, SheetActions, Row } from "./parts";

export function AddMark() {
  return (
    <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 7, border: "1.5px dashed var(--ink-4)", display: "grid", placeItems: "center", marginLeft: -6, flex: "none" }}>
      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M6 1.5v9M1.5 6h9" />
      </svg>
    </span>
  );
}

const FREQUENCY_LONG: Record<RecurringFrequency, string> = { monthly: "Monthly", weekly: "Weekly", "bi-weekly": "Every 2 weeks", quarterly: "Quarterly", annual: "Yearly" };

/** The day field's unit: "20" → "th". */
function ordinal(day: string): string {
  const n = Number.parseInt(day, 10);
  return Number.isFinite(n) && n >= 1 ? ordinalDay(n).slice(String(n).length) : "";
}

/** A labelled box to type in: the setup tasks' field. */
function BoxField({
  label,
  value,
  onChange,
  placeholder,
  maxLength,
  inputMode,
  type = "text",
  prefix,
  suffix,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  inputMode?: "text" | "numeric" | "decimal";
  type?: string;
  prefix?: string;
  suffix?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  return (
    <label className="es-boxfield" htmlFor={id}>
      <span className="es-mono es-setup-cap">{label}</span>
      <span className="es-boxfield-in">
        {prefix && <span aria-hidden="true">{prefix}</span>}
        <input id={id} type={type} value={value} inputMode={inputMode} placeholder={placeholder} maxLength={maxLength} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} className="es-bare" />
        {suffix && <span aria-hidden="true" className="es-boxfield-suffix">{suffix}</span>}
      </span>
    </label>
  );
}

/**
 * The repeating-payment form, shared by You > Repeating and the Finish
 * setting up card. Validation lives in `buildRecurringRule`.
 */
export function RuleForm({
  rule,
  draft,
  validate,
  categories,
  onSave,
  onCancel,
  onDelete,
  setup = false,
  onAddCategory,
  newCategoryNonce = 0,
  submitLabel = "Save",
}: {
  rule: RecurringExpense | null;
  /** Makes a category of the person's own; the form then picks it. Setup only. */
  onAddCategory?: (name: string) => { id: string } | { error: string };
  /** Setup only: each change opens the new-category field (Today's "+ Add your first category"). */
  newCategoryNonce?: number;
  /** Setup only: the one button's words. */
  submitLabel?: string;
  /** Starting values for a new rule. */
  draft?: { remark?: string; category?: string };
  /** Return a message to refuse the rule (e.g. a duplicate name). */
  validate?: (r: RecurringExpense) => string | null;
  categories: CategoryMeta[];
  onSave: (r: RecurringExpense) => void;
  onCancel: () => void;
  onDelete?: (id: string) => void;
  /**
   * The first-run version, inline in the Finish setting up card: boxed
   * fields, the day beside the amount, one button. Nothing is pre-picked (no
   * category, no day) and a category is never made for the person: with none
   * yet, the "+" field is open. The card owns "Add another" and "Done".
   * Same rule, same validation (plus plainer words for the two it needs).
   */
  setup?: boolean;
}) {
  const { symbol } = useCurrency();
  const startNext = rule ? (nextOccurrence(rule) ?? new Date()) : new Date();

  const [remark, setRemark] = useState(rule?.remark ?? draft?.remark ?? "");
  const [amount, setAmount] = useState(rule ? String(rule.amount) : "");
  const [categoryState, setCategory] = useState<CategoryId>(rule?.category ?? draft?.category ?? (setup ? "" : (categories[0]?.id ?? "")));
  const category = categoryState;
  const [frequency, setFrequency] = useState<RecurringFrequency>(rule?.frequency ?? "monthly");
  const [day, setDay] = useState(rule?.day != null ? String(rule.day) : setup ? "" : String(new Date().getDate()));
  const [date, setDate] = useState(isoDate(startNext));
  const [armed, setArmed] = useState(false);
  // In setup with no categories, the "+" field starts open: it is the only way to pick one.
  // Setup: the "+" field opens only when asked for (Today's "+ Add your first
  // category", or "+ New category"); the ideas sit in the category row itself.
  const [newCat, setNewCat] = useState<string | null>(null);
  /** Setup: an idea picked ("Food"): made into a category only when the cost is saved. */
  const [pendingCat, setPendingCat] = useState<string | null>(null);
  // Focus the field only when the person asked for it (not when it is open by default).
  const [focusNew, setFocusNew] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const strip = useRef<HTMLDivElement>(null);

  // The chosen category can sit past the edge of the strip; bring it into
  // view on open, or the form looks as if nothing were chosen.
  useEffect(() => {
    const el = strip.current;
    const on = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.offsetWidth / 2;
  }, []);

  const seenNonce = useRef(newCategoryNonce);
  useEffect(() => {
    if (newCategoryNonce === seenNonce.current) return;
    seenNonce.current = newCategoryNonce;
    setFocusNew(true);
    setNewCat((v) => v ?? "");
  }, [newCategoryNonce]);

  const build = (active: boolean, made?: CategoryMeta): RecurringExpense | null => {
    const cats = made ? [...categories, made] : categories;
    const chosen = made ? made.id : category;
    if (setup && !rule) {
      const problem = setupRuleProblem({ amount, frequency, day, category: chosen, categories: cats });
      if (problem) {
        setError(problem);
        return null;
      }
    }
    const out = buildRecurringRule({ remark, amount, category: chosen, frequency, day, date, active }, { rule, categories: cats });
    if ("error" in out) {
      setError(out.error);
      return null;
    }
    const refused = validate?.(out.rule) ?? null;
    if (refused) {
      setError(refused);
      return null;
    }
    return out.rule;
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

  if (setup && !rule) {
    const have = new Set(categories.map((c) => c.label.toLowerCase()));
    const newCatSuggestions = CATEGORY_SUGGESTIONS.filter((sg) => !have.has(sg.toLowerCase()));
    const hit = (on: boolean) => ({ ...chip(on), minHeight: 44, height: "auto", padding: "0 14px", fontSize: 14 });
    return (
      <>
        <BoxField label="NAME" value={remark} onChange={setRemark} placeholder="Home loan EMI, SIP, Rent" maxLength={MAX_REMARK_LENGTH} />
        <div role="group" aria-label="Common fixed costs" className="es-setup-chips es-setup-row">
          {FIXED_SUGGESTIONS.map((sg) => (
            <button
              key={sg}
              type="button"
              className="es-btn es-press"
              onClick={() => {
                setRemark(sg === "Other" ? "" : sg);
                const c = categoryForFixed(sg, categories);
                if (c) setCategory(c);
              }}
              style={{ ...hit(false), fontWeight: 500 }}
            >
              {sg}
            </button>
          ))}
        </div>
        <div className="es-setup-pair">
          <BoxField label="AMOUNT" value={amount} onChange={(v) => setAmount(typedAmount(v))} inputMode="decimal" prefix={symbol} placeholder="12000" />
          {frequency === "monthly" ? (
            <BoxField label="DAY" value={day} onChange={(v) => setDay(v.replace(/\D/g, "").slice(0, 2))} inputMode="numeric" placeholder="20" suffix={ordinal(day)} />
          ) : (
            <BoxField label="NEXT ONE ON" value={date} onChange={setDate} type="date" />
          )}
        </div>
        <p className="es-mono es-setup-cap">CATEGORY</p>
        {/* One row: the person's own categories, then ideas (dashed) that
            become a category only when the cost is saved, then "+ New". */}
        <div role="group" aria-label="Category" className="es-setup-chips es-setup-row">
          {/* First in the row, so it is in view without a swipe. */}
          {onAddCategory && newCat === null && (
            <button
              type="button"
              className="es-btn es-press"
              onClick={() => {
                setFocusNew(true);
                setNewCat("");
              }}
              style={{ ...hit(false), borderStyle: "dashed" }}
            >
              + New category
            </button>
          )}
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              aria-pressed={!pendingCat && category === c.id}
              className="es-btn es-press"
              onClick={() => {
                setCategory(c.id);
                setPendingCat(null);
              }}
              style={hit(!pendingCat && category === c.id)}
            >
              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: homeColor(c.id, c) }} />
              {c.label}
            </button>
          ))}
          {onAddCategory &&
            newCatSuggestions.map((sg) => (
              <button
                key={sg}
                type="button"
                aria-pressed={pendingCat === sg}
                className="es-btn es-press"
                onClick={() => {
                  setPendingCat(sg);
                  setCategory("");
                  setNewCat(null);
                }}
                style={{ ...hit(pendingCat === sg), borderStyle: pendingCat === sg ? "solid" : "dashed", fontWeight: 500 }}
              >
                {sg}
              </button>
            ))}
        </div>
        {onAddCategory && newCat !== null && (
          <>
            <div className="es-setup-inline">
              <BoxField label="NEW CATEGORY" value={newCat} onChange={(v) => { setNewCat(v); setCatError(null); }} placeholder="Rent, Insurance, Loans" maxLength={MAX_CATEGORY_NAME} autoFocus={focusNew} />
              <button
                type="button"
                className="es-btn es-press es-setup-cta es-setup-quiet"
                onClick={() => {
                  const r = onAddCategory(newCat);
                  if ("error" in r) return setCatError(r.error);
                  setCategory(r.id);
                  setPendingCat(null);
                  setNewCat(null);
                  setCatError(null);
                }}
              >
                Add category
              </button>
            </div>
            {catError && <Said tone="err">{catError}</Said>}
          </>
        )}
        <p className="es-mono es-setup-cap">HOW OFTEN</p>
        <div role="radiogroup" aria-label="How often" className="es-setup-chips es-setup-row">
          {FREQUENCIES.map((f) => (
            <button key={f} type="button" role="radio" aria-checked={frequency === f} className="es-btn es-press" onClick={() => setFrequency(f)} style={hit(frequency === f)}>
              {FREQUENCY_LONG[f]}
            </button>
          ))}
        </div>
        <p className="es-setup-note">Ones already paid this month are logged on their day, so nothing is counted twice.</p>
        {error && <Said tone="err">{error}</Said>}
        <div className="es-setup-act">
          <button
            type="button"
            className="es-btn es-press es-setup-cta"
            onClick={() => {
              // An idea picked in the category row is made now, with the cost.
              let made: CategoryMeta | undefined;
              if (pendingCat && onAddCategory && !build(true, { id: "__check__", label: pendingCat, color: "", bgColor: "", icon: "Tag" })) return;
              if (pendingCat && onAddCategory) {
                const c = onAddCategory(pendingCat);
                if ("error" in c) return setError(c.error);
                made = { id: c.id, label: pendingCat, color: "", bgColor: "", icon: "Tag" };
              }
              const r = build(true, made);
              if (r) onSave(r);
            }}
          >
            {submitLabel}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <AmountField label="How much" symbol={symbol} value={amount} onChange={setAmount} autoFocus={!rule} />
      <Field label="What is it" value={remark} onChange={setRemark} placeholder="Rent, Netflix, SIP…" maxLength={MAX_REMARK_LENGTH} />

      <span className="es-grp" style={{ display: "block", margin: "16px 0 8px" }}>
        Category
      </span>
      {categories.length === 0 ? (
        <>
          <Note>Add a category first.</Note>
          <Row href="/settings/categories" label="Add a category" />
        </>
      ) : (
        <div ref={strip} className="es-scroll" data-no-month-swipe="" style={{ scrollBehavior: "smooth",  display: "flex", gap: 6, overflowX: "auto", margin: "0 -20px", padding: "0 20px 4px", scrollbarWidth: "none" }}>
          {categories.map((c) => (
            <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)} style={{ ...chip(category === c.id), flex: "none" }}>
              <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 4, background: homeColor(c.id, c) }} />
              {c.label}
            </button>
          ))}
        </div>
      )}

      <span className="es-grp" style={{ display: "block", margin: "16px 0 8px" }}>
        Every
      </span>
      <Segmented
        label="How often"
        value={frequency}
        onPick={setFrequency}
        options={FREQUENCIES.map((f) => ({ value: f, label: FREQUENCY_SHORT[f] }))}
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
          disabled={categories.length === 0 && !rule}
          onClick={() => {
            const r = build(rule?.active ?? true);
            if (r) onSave(r);
          }}
        >
          {rule ? "Save" : "Add"}
        </Btn>
        {rule && onDelete ? (
          <Btn kind={armed ? "danger" : "quiet"} label={armed ? `Confirm delete ${rule.remark}` : `Delete ${rule.remark}`} onClick={() => (armed ? onDelete?.(rule.id) : setArmed(true))}>
            {armed ? "Sure? Delete" : "Delete"}
          </Btn>
        ) : (
          <Btn onClick={onCancel}>Cancel</Btn>
        )}
      </SheetActions>
      {rule && onDelete && armed && <Note style={{ textAlign: "right" }}>Tap again to delete. Entries it already logged stay.</Note>}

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
