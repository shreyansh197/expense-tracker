"use client";

import { useState, useMemo, useCallback, useEffect } from "react";
import {
  Delete,
  LayoutGrid,
  MoreHorizontal,
  Tv,
  Car,
  ShoppingCart,
  UtensilsCrossed,
  ShoppingBag,
  CreditCard,
  Wifi,
  TrendingUp,
  Tag,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { getAllCategories } from "@/lib/categories";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { useAutoRules } from "@/components/settings/AutoRulesManager";
import type { Expense, ExpenseInput, CategoryId } from "@/types";

/*
  Fast path for adding an expense, built for one thumb.
  Order top to bottom: amount, category, date and note, keypad, Add.
  Every category is reachable inside this sheet: the top few sit in the row,
  and "All" swaps the keypad for the full list. Nothing here opens the old form.
  The old form is only behind "Full form" (top corner, labeled), for other dates,
  currencies, receipt scan and voice.
*/

const ICONS: Record<string, LucideIcon> = {
  Tv, Car, ShoppingCart, UtensilsCrossed, ShoppingBag, MoreHorizontal, CreditCard, Wifi, TrendingUp, Tag,
};

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "back"] as const;
const NUM: React.CSSProperties = { fontVariantNumeric: "tabular-nums" };
const MAX_AMOUNT = 10_000_000;
const ROW_CHIPS = 4;
/* keypad area: 4 rows of 52 plus 3 gaps of 8 */
const PAD_HEIGHT = 232;

export interface QuickPrefill {
  amount?: number;
  category?: string;
  remark?: string;
}

interface AddExpenseSheetProps {
  expenses: Expense[];
  prefill?: QuickPrefill;
  onSubmit: (data: ExpenseInput) => Promise<void>;
  onClose: () => void;
  onMore: (prefill: QuickPrefill) => void;
}

function grouped(raw: string): string {
  if (!raw) return "0";
  const [whole, decimals] = raw.split(".");
  const head = Number(whole || "0").toLocaleString("en-IN");
  return decimals !== undefined ? `${head}.${decimals}` : head;
}

export function AddExpenseSheet({ expenses, prefill, onSubmit, onClose, onMore }: AddExpenseSheetProps) {
  const { settings } = useSettings();
  const { symbol } = useCurrency();
  const { rules } = useAutoRules();

  const [amount, setAmount] = useState(prefill?.amount ? String(prefill.amount) : "");
  const [category, setCategory] = useState<string>(prefill?.category ?? "");
  const [manual, setManual] = useState(!!prefill?.category);
  const [picking, setPicking] = useState(false);
  const [remark, setRemark] = useState(prefill?.remark ?? "");
  const [yesterday, setYesterday] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  const all = useMemo(
    () => getAllCategories(settings.customCategories, settings.hiddenDefaults),
    [settings.customCategories, settings.hiddenDefaults],
  );

  /* most used this month first, so the thing you log most is under your thumb */
  const ordered = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of expenses) {
      if (!e.deletedAt) counts.set(e.category, (counts.get(e.category) ?? 0) + 1);
    }
    return all
      .map((c, i) => ({ c, i }))
      .sort((a, b) => (counts.get(b.c.id) ?? 0) - (counts.get(a.c.id) ?? 0) || a.i - b.i)
      .map((x) => x.c);
  }, [all, expenses]);

  /* the row: top few, with the chosen category always visible */
  const rowCategories = useMemo(() => {
    const top = ordered.slice(0, ROW_CHIPS);
    if (category && !top.some((c) => c.id === category)) {
      const chosen = ordered.find((c) => c.id === category);
      if (chosen) return [chosen, ...top.slice(0, ROW_CHIPS - 1)];
    }
    return top;
  }, [ordered, category]);

  /* auto-rules from Settings: fill the category from the note or amount until you choose one */
  useEffect(() => {
    if (manual) return;
    const n = parseFloat(amount);
    for (const r of rules) {
      if (!r.enabled || r.action.type !== "set_category") continue;
      const { field, operator, value } = r.condition;
      let match = false;
      if (field === "remark" && remark.trim()) {
        const rv = remark.toLowerCase();
        const cv = value.toLowerCase();
        if (operator === "contains") {
          match = cv.split(",").map((k) => k.trim()).filter(Boolean).some((k) => rv.includes(k));
        } else if (operator === "equals") match = rv === cv;
        else if (operator === "starts_with") match = rv.startsWith(cv);
        else if (operator === "ends_with") match = rv.endsWith(cv);
      } else if (field === "amount" && !isNaN(n)) {
        if (operator === "between") {
          const [lo, hi] = value.split(",").map(parseFloat);
          match = !isNaN(lo) && !isNaN(hi) && n >= lo && n <= hi;
        } else {
          const t = parseFloat(value);
          if (operator === "greater_than") match = n > t;
          else if (operator === "less_than") match = n < t;
          else if (operator === "equals") match = n === t;
        }
      }
      if (match && all.some((c) => c.id === r.action.value)) {
        setCategory(r.action.value);
        return;
      }
    }
  }, [remark, amount, rules, manual, all]);

  const choose = (id: string) => {
    setCategory((prev) => (prev === id ? "" : id));
    setManual(true);
    setPicking(false);
    setError("");
  };

  const press = useCallback((key: string) => {
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(10);
    setError("");
    setAmount((prev) => {
      if (key === "back") return prev.slice(0, -1);
      if (key === ".") return prev.includes(".") ? prev : `${prev || "0"}.`;
      const dot = prev.indexOf(".");
      if (dot !== -1 && prev.length - dot > 2) return prev;
      if (prev.length >= 10) return prev;
      if (prev === "0") return key;
      return prev + key;
    });
  }, []);

  /* physical keyboard on desktop */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key >= "0" && e.key <= "9") press(e.key);
      else if (e.key === ".") press(".");
      else if (e.key === "Backspace") press("back");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press]);

  const value = parseFloat(amount);
  const valid = !isNaN(value) && value > 0 && value <= MAX_AMOUNT;
  const canAdd = valid && !!category && !busy;
  const categoryLabel = all.find((c) => c.id === category)?.label ?? "";

  const submit = async () => {
    if (!canAdd) return;
    setBusy(true);
    setError("");
    const date = new Date();
    if (yesterday) date.setDate(date.getDate() - 1);
    try {
      await onSubmit({
        category: category as CategoryId,
        amount: value,
        day: date.getDate(),
        month: date.getMonth() + 1,
        year: date.getFullYear(),
        remark: remark.trim() || undefined,
      });
      localStorage.setItem("expenstream-last-category", category);
      if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate([20, 30, 20]);
      setDone(true);
      setTimeout(onClose, 450);
    } catch {
      setError("Could not save. Check your connection and try again.");
      setBusy(false);
    }
  };

  const buttonLabel = done
    ? "Added"
    : !valid
      ? "Enter an amount"
      : !category
        ? "Choose a category"
        : `Add ${symbol}${grouped(amount)} to ${categoryLabel}`;

  const chipStyle = (selected: boolean): React.CSSProperties =>
    selected
      ? { background: "var(--accent)", color: "var(--on-accent)", border: "1px solid var(--accent)" }
      : { background: "var(--surface-secondary)", color: "var(--text-primary)", border: "1px solid var(--border)" };

  return (
    <div className="px-4 pb-4" role="group" aria-label="Add expense">
      {/* amount, with the rare action in the far corner, away from the thumb */}
      <div className="relative pb-4 pt-2" aria-live="polite">
        <button
          type="button"
          onClick={() =>
            onMore({
              amount: valid ? value : undefined,
              category: category || undefined,
              remark: remark.trim() || undefined,
            })
          }
          aria-label="Open the full form: other dates, currency, receipt scan, voice"
          className="absolute right-0 top-0 flex min-h-11 items-center px-2 text-sm"
          style={{ color: "var(--text-secondary)" }}
        >
          Full form
        </button>
        <div className="flex items-baseline justify-center gap-1.5">
          <span className="text-xl" style={{ color: "var(--text-muted)" }}>
            {symbol}
          </span>
          <span
            className="text-[44px] font-medium leading-none"
            style={{
              ...NUM,
              letterSpacing: "-0.02em",
              color: amount ? "var(--text-primary)" : "var(--text-muted)",
            }}
          >
            {grouped(amount)}
          </span>
        </div>
      </div>

      {/* category: All, then the ones you use most */}
      <div className="flex gap-2">
        <button
          type="button"
          aria-pressed={picking}
          onClick={() => setPicking((v) => !v)}
          className="flex h-11 shrink-0 items-center gap-2 rounded-[10px] px-3 text-sm font-medium transition-colors duration-150"
          style={
            picking
              ? { background: "var(--accent-soft)", color: "var(--accent)", border: "1px solid var(--accent-border)" }
              : chipStyle(false)
          }
        >
          <LayoutGrid size={16} strokeWidth={1.5} aria-hidden="true" />
          All
        </button>
        <div role="radiogroup" aria-label="Category" className="scrollbar-hide flex min-w-0 flex-1 gap-2 overflow-x-auto">
          {rowCategories.map((cat) => {
            const selected = category === cat.id;
            const Icon = (cat.icon && ICONS[cat.icon]) || Tag;
            return (
              <button
                key={cat.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => choose(cat.id)}
                className="flex h-11 shrink-0 items-center gap-2 rounded-[10px] px-3 text-sm font-medium transition-colors duration-150"
                style={chipStyle(selected)}
              >
                <Icon size={16} strokeWidth={1.5} aria-hidden="true" />
                {cat.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* date and note */}
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setYesterday((v) => !v)}
          aria-label={`Date: ${yesterday ? "yesterday" : "today"}. Tap to change.`}
          className="h-11 shrink-0 rounded-[10px] px-3 text-sm transition-colors duration-150"
          style={chipStyle(false)}
        >
          {yesterday ? "Yesterday" : "Today"}
        </button>
        <input
          type="text"
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
          placeholder="Note"
          maxLength={200}
          autoComplete="off"
          aria-label="Note"
          className="h-11 min-w-0 flex-1 rounded-[10px] px-3"
          style={{
            fontSize: 16,
            background: "var(--surface-secondary)",
            color: "var(--text-primary)",
            border: "1px solid var(--border)",
          }}
        />
      </div>

      {/* keypad, or the full category list in the same space */}
      <div className="mt-3" style={{ height: PAD_HEIGHT }}>
        {picking ? (
          <div
            role="radiogroup"
            aria-label="All categories"
            className="grid h-full grid-cols-2 content-start gap-2 overflow-y-auto"
          >
            {ordered.map((cat) => {
              const selected = category === cat.id;
              const Icon = (cat.icon && ICONS[cat.icon]) || Tag;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => choose(cat.id)}
                  className="flex h-11 min-w-0 items-center gap-2 rounded-[10px] px-3 text-left text-sm font-medium transition-colors duration-150"
                  style={chipStyle(selected)}
                >
                  <Icon size={16} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{cat.label}</span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2" role="group" aria-label="Amount keypad">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                aria-label={k === "back" ? "Delete" : k === "." ? "Decimal point" : k}
                className="flex h-[52px] select-none items-center justify-center rounded-[10px] text-[22px] font-medium transition-colors duration-150 active:scale-[0.97] active:bg-[var(--surface-tertiary)]"
                style={{
                  ...NUM,
                  background: "var(--surface-secondary)",
                  color: k === "back" ? "var(--text-secondary)" : "var(--text-primary)",
                }}
              >
                {k === "back" ? <Delete size={22} strokeWidth={1.5} aria-hidden="true" /> : k}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-3 text-sm" style={{ color: "var(--danger-text)" }}>
          {error}
        </p>
      )}

      {/* Add: last and lowest, the easiest thing to reach */}
      <button
        type="button"
        onClick={submit}
        disabled={!canAdd}
        aria-live="polite"
        className="mt-3 flex h-14 w-full items-center justify-center rounded-[10px] px-4 text-base font-medium transition-colors duration-150 active:scale-[0.98]"
        style={
          canAdd || done
            ? { background: "var(--accent)", color: "var(--on-accent)" }
            : { background: "var(--surface-secondary)", color: "var(--text-muted)" }
        }
      >
        <span className="truncate">{buttonLabel}</span>
      </button>
    </div>
  );
}
