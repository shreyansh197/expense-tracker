"use client";

import { useState } from "react";
import { getDaysInMonth } from "@/lib/utils";
import type { Expense } from "@/types";
import type { FormDraft } from "@/components/home/MorphExpenseForm";
import type { MonthLedger } from "./useMonthLedger";

interface EntryInspectorProps {
  ledger: MonthLedger;
  expense: Expense | null;
  symbol: string;
  onSave: (draft: FormDraft, editId: string) => void;
  onDelete: (expense: Expense) => void;
}

/**
 * All entries on an iPad: the entry you tapped, open for editing in a
 * panel down the right edge, beside the list — no form jumping open over
 * what you were reading. Change the amount, what it was, its category or
 * its day, and Done saves it; the list updates beside you.
 */
export function EntryInspector({ ledger, expense, symbol, onSave, onDelete }: EntryInspectorProps) {
  if (!expense) {
    return (
      <aside aria-label="Entry" className="es-inspector">
        <span className="es-grp">Entry</span>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--ink-3)" }}>
          Tap an entry in the list to change its amount, what it was, its category or its day here.
        </p>
      </aside>
    );
  }
  // Keyed on the entry, so picking another starts a fresh draft.
  return <Editor key={`${expense.id}-${expense.updatedAt}`} ledger={ledger} expense={expense} symbol={symbol} onSave={onSave} onDelete={onDelete} />;
}

function Editor({ ledger, expense: e, symbol, onSave, onDelete }: { ledger: MonthLedger; expense: Expense } & Omit<EntryInspectorProps, "ledger" | "expense">) {
  const [amount, setAmount] = useState(String(e.amount));
  const [remark, setRemark] = useState(e.remark ?? "");
  const [category, setCategory] = useState(e.category);
  const [date, setDate] = useState(`${e.year}-${String(e.month).padStart(2, "0")}-${String(e.day).padStart(2, "0")}`);

  const value = Math.round((Number.parseFloat(amount) || 0) * 100) / 100;
  const [yy, mm, dd] = date.split("-").map(Number);
  const changed =
    value !== e.amount || remark.trim() !== (e.remark ?? "") || category !== e.category || `${yy}-${mm}-${dd}` !== `${e.year}-${e.month}-${e.day}`;
  const valid = value > 0 && !!yy && !!mm && !!dd;

  const done = () => {
    if (!valid || !changed) return;
    onSave({ category, amount: value, remark: remark.trim(), day: Math.min(dd, getDaysInMonth(mm, yy)), month: mm, year: yy }, e.id);
  };

  return (
    <aside aria-label={`Entry: ${e.remark || ledger.categoryName(e.category)}`} className="es-inspector">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="es-grp">Entry</span>
        <button
          type="button"
          className="es-btn es-press"
          onClick={done}
          disabled={!valid || !changed}
          style={{ height: 32, padding: "0 12px", borderRadius: 10, background: "var(--ink)", color: "var(--paper)", fontSize: 13, fontWeight: 600, opacity: valid && changed ? 1 : 0.45 }}
        >
          Done
        </button>
      </div>

      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="es-grp" style={{ fontSize: 11 }}>
          Amount
        </span>
        <span style={{ display: "flex", alignItems: "baseline", gap: 6, borderBottom: "2px solid var(--ink)", paddingBottom: 6 }}>
          <span style={{ fontSize: 20 }}>{symbol}</span>
          <input
            value={amount}
            inputMode="decimal"
            onChange={(ev) => setAmount(ev.target.value.replace(/[^0-9.]/g, ""))}
            onKeyDown={(ev) => ev.key === "Enter" && done()}
            className="es-display es-fs-30"
            style={{ flex: 1, minWidth: 0, border: "none", background: "transparent", fontSize: 30, color: "var(--ink)", padding: 0 }}
          />
        </span>
      </label>

      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="es-grp" style={{ fontSize: 11 }}>
          What was it
        </span>
        <input
          value={remark}
          placeholder={ledger.categoryName(category)}
          onChange={(ev) => setRemark(ev.target.value)}
          onKeyDown={(ev) => ev.key === "Enter" && done()}
          style={{ height: 42, boxSizing: "border-box", padding: "0 12px", borderRadius: 12, border: "1px solid var(--edge)", background: "var(--paper)", color: "var(--ink)", fontSize: 15 }}
        />
      </label>

      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <span className="es-grp" style={{ fontSize: 11 }}>
          Category
        </span>
        <div role="radiogroup" aria-label="Category" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {ledger.meta.map((c) => {
            const on = c.id === category;
            return (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={on}
                className="es-btn es-press"
                onClick={() => setCategory(c.id)}
                style={{
                  height: 30,
                  padding: "0 10px",
                  borderRadius: 15,
                  border: on ? "none" : "1px solid var(--edge)",
                  background: on ? ledger.colors[c.id] : "transparent",
                  color: on ? "var(--on-cat)" : "var(--ink)",
                  fontSize: 12.5,
                  fontWeight: on ? 650 : 500,
                }}
              >
                {c.label}
              </button>
            );
          })}
        </div>
      </div>

      <label style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <span className="es-grp" style={{ fontSize: 11 }}>
          Date
        </span>
        <input
          type="date"
          value={date}
          onChange={(ev) => setDate(ev.target.value)}
          style={{ height: 42, boxSizing: "border-box", padding: "0 12px", borderRadius: 12, border: "1px solid var(--edge)", background: "var(--paper)", color: "var(--ink)", fontSize: 15 }}
        />
      </label>

      {e.isRecurring && <p style={{ margin: 0, fontSize: 12.5, color: "var(--ink-3)" }}>Logged by a recurring payment.</p>}

      <button
        type="button"
        className="es-btn es-press"
        onClick={() => onDelete(e)}
        style={{ flex: "none", marginTop: "auto", height: 44, borderRadius: 12, border: "1px solid var(--over)", color: "var(--over)", fontSize: 14, fontWeight: 600, display: "grid", placeItems: "center" }}
      >
        Delete entry
      </button>
    </aside>
  );
}
