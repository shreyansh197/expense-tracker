"use client";

import type { Expense } from "@/types";
import type { MonthLedger } from "./useMonthLedger";

interface EntryInspectorProps {
  ledger: MonthLedger;
  expense: Expense | null;
  formatCurrency: (n: number) => string;
  onEdit: (expense: Expense, el: HTMLElement) => void;
  onRepeat: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
}

/**
 * All entries on an iPad: the entry you tapped, beside the list, instead
 * of the form jumping open over it. From here it can be edited (the form
 * opens out of the Edit button, the same morph as everywhere else), logged
 * again today, or deleted — the three things the phone's swipe offers.
 */
export function EntryInspector({ ledger, expense: e, formatCurrency, onEdit, onRepeat, onDelete }: EntryInspectorProps) {
  if (!e) {
    return (
      <aside aria-label="Entry" className="es-inspector">
        <span className="es-grp">Entry</span>
        <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--ink-3)" }}>
          Tap an entry in the list to see it here, edit it, or log it again.
        </p>
      </aside>
    );
  }

  const name = e.remark || ledger.categoryName(e.category);
  const date = new Date(e.year, e.month - 1, e.day).toLocaleDateString("en", { weekday: "long", day: "numeric", month: "long" });

  return (
    <aside aria-label={`Entry: ${name}`} className="es-inspector" key={e.id}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span className="es-grp">Entry</span>
        <button
          type="button"
          className="es-btn es-press"
          data-es-origin={`INSPECT-${e.id}`}
          onClick={(ev) => onEdit(e, ev.currentTarget)}
          style={{ height: 32, padding: "0 12px", borderRadius: 10, background: "var(--ink)", color: "var(--paper)", fontSize: 13, fontWeight: 600 }}
        >
          Edit
        </button>
      </div>
      <span className="es-display" style={{ fontSize: 40, lineHeight: 1, letterSpacing: "-1px" }}>
        {formatCurrency(e.amount)}
      </span>
      <div style={{ display: "flex", flexDirection: "column", gap: 12, borderTop: "1px dashed var(--rule)", paddingTop: 14 }}>
        <Line label="What">{name}</Line>
        <Line label="Category">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
            <span style={{ width: 9, height: 9, borderRadius: 5, background: ledger.colors[e.category] ?? "var(--ink-3)" }} />
            {ledger.categoryName(e.category)}
          </span>
        </Line>
        <Line label="When">{date}</Line>
        {e.isRecurring && <Line label="How">Logged by a recurring payment</Line>}
      </div>
      <div style={{ marginTop: "auto", display: "flex", gap: 8, paddingTop: 10 }}>
        <button
          type="button"
          className="es-btn es-press"
          onClick={() => onRepeat(e)}
          style={{ flex: 1, height: 42, borderRadius: 12, border: "1px solid var(--edge)", fontSize: 14, fontWeight: 600 }}
        >
          Log again today
        </button>
        <button
          type="button"
          className="es-btn es-press"
          onClick={() => onDelete(e)}
          aria-label={`Delete ${name}`}
          style={{ height: 42, padding: "0 14px", borderRadius: 12, border: "1px solid var(--over)", color: "var(--over)", fontSize: 14, fontWeight: 600 }}
        >
          Delete
        </button>
      </div>
    </aside>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      <span className="es-grp" style={{ fontSize: 10 }}>
        {label}
      </span>
      <span style={{ fontSize: 15 }}>{children}</span>
    </div>
  );
}
