"use client";

import { useState } from "react";
import { useCurrency } from "@/hooks/useCurrency";
import { useSettings } from "@/hooks/useSettings";
import { subMoney } from "@/lib/money";
import { isoDay, METHOD_LABEL } from "@/lib/work";
import type { Ledger, LedgerInput, Payment, PaymentInput, PaymentMethod } from "@/types";
import { ActionRow, AmountField, Btn, Field, Note, Said, Segmented, SheetActions } from "@/components/you/parts";

const MAX_AMOUNT = 10_000_000;
const METHODS: PaymentMethod[] = ["upi", "bank_transfer", "cash", "cheque", "other"];

function chip(on: boolean) {
  return {
    height: 32,
    padding: "0 11px",
    borderRadius: 9,
    fontSize: 12.5,
    fontWeight: 600,
    fontFamily: "inherit",
    cursor: "pointer",
    flex: "none" as const,
    border: `1px solid ${on ? "var(--ink)" : "var(--rule)"}`,
    background: on ? "var(--ink)" : "transparent",
    color: on ? "var(--paper)" : "var(--ink-2)",
    transition: "background .18s, color .18s, border-color .18s",
  };
}

function plusDays(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return isoDay(d);
}

function endOfMonth(): string {
  const d = new Date();
  return isoDay(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

/**
 * A ledger: who owes it, how much, by when. Tags and notes are there for
 * whoever wants them, below the fold of the sheet rather than in the way.
 */
export function LedgerFormSheet({
  ledger,
  onSave,
  onCancel,
}: {
  ledger: Ledger | null;
  onSave: (input: LedgerInput) => void | Promise<void>;
  onCancel: () => void;
}) {
  const { symbol } = useCurrency();
  const { settings } = useSettings();
  const [name, setName] = useState(ledger?.name ?? "");
  const [amount, setAmount] = useState(ledger ? String(ledger.expectedAmount) : "");
  const [due, setDue] = useState(ledger?.dueDate ? ledger.dueDate.slice(0, 10) : "");
  const [tags, setTags] = useState((ledger?.tags ?? []).join(", "));
  const [notes, setNotes] = useState(ledger?.notes ?? "");
  const [more, setMore] = useState(Boolean(ledger?.tags.length || ledger?.notes));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const quick = [
    { label: "In a week", value: plusDays(7) },
    { label: "In 2 weeks", value: plusDays(14) },
    { label: "Month end", value: endOfMonth() },
    { label: "No date", value: "" },
  ];

  const save = async () => {
    const value = Number(amount);
    if (!name.trim()) return setError("Who is it from?");
    if (!Number.isFinite(value) || value <= 0) return setError("How much is expected?");
    if (value > MAX_AMOUNT) return setError("That is more than a ledger can hold.");
    setBusy(true);
    try {
      await onSave({
        name: name.trim().slice(0, 120),
        expectedAmount: value,
        currency: ledger?.currency ?? settings.currency ?? "INR",
        status: ledger?.status ?? "active",
        dueDate: due || undefined,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean)
          .slice(0, 10),
        notes: notes.trim(),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Field label="From" value={name} onChange={setName} placeholder="Client or project" maxLength={120} autoFocus={!ledger} />
      <AmountField label="Expected" symbol={symbol} value={amount} onChange={setAmount} onEnter={() => void save()} />

      <span className="es-grp" style={{ display: "block", margin: "16px 0 8px" }}>
        Due
      </span>
      <div className="es-scroll" data-no-month-swipe="" style={{ display: "flex", gap: 6, overflowX: "auto", margin: "0 -20px", padding: "0 20px 4px", scrollbarWidth: "none" }}>
        {quick.map((q) => (
          <button key={q.label} type="button" aria-pressed={due === q.value} onClick={() => setDue(q.value)} style={chip(due === q.value)}>
            {q.label}
          </button>
        ))}
      </div>
      <Field label="Or on" value={due} onChange={setDue} type="date" />

      {more ? (
        <>
          <Field label="Tags" value={tags} onChange={setTags} placeholder="design, retainer" />
          <Field label="Notes" value={notes} onChange={setNotes} placeholder="Invoice #, contact…" />
        </>
      ) : (
        <div style={{ marginTop: 10 }}>
          <ActionRow label="Add tags or notes" arrow={false} onClick={() => setMore(true)} />
        </div>
      )}

      {error && <Said tone="err">{error}</Said>}
      <SheetActions>
        <Btn kind="ink" disabled={busy} onClick={() => void save()} style={{ flex: 1 }}>
          {ledger ? "Save" : "Add ledger"}
        </Btn>
        <Btn onClick={onCancel}>Cancel</Btn>
      </SheetActions>
    </>
  );
}

/**
 * A payment in. Opens holding what is still owed — the usual case is being
 * paid the rest — with today's date and one tap for the method. A partial
 * payment is a number typed over the one that is there.
 */
export function PaymentFormSheet({
  ledger,
  received,
  payment,
  onSave,
  onDelete,
  onCancel,
}: {
  ledger: Ledger;
  received: number;
  payment: Payment | null;
  onSave: (input: PaymentInput) => void | Promise<void>;
  onDelete?: () => void;
  onCancel: () => void;
}) {
  const { symbol, formatCurrency } = useCurrency();
  const left = Math.max(0, subMoney(ledger.expectedAmount, received));
  const [amount, setAmount] = useState(payment ? String(payment.amount) : left > 0 ? String(left) : "");
  const [date, setDate] = useState(payment ? payment.date.slice(0, 10) : isoDay());
  const [method, setMethod] = useState<PaymentMethod>(payment?.method ?? "upi");
  const [reference, setReference] = useState(payment?.reference ?? "");
  const [armed, setArmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const today = isoDay();
  const yesterday = (() => {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return isoDay(d);
  })();

  const save = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return setError("How much came in?");
    if (value > MAX_AMOUNT) return setError("That is more than one payment can hold.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return setError("Pick the day it came in.");
    setBusy(true);
    try {
      await onSave({ ledgerId: ledger.id, amount: value, date, method, reference: reference.trim() || undefined, notes: payment?.notes });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <AmountField label="Received" symbol={symbol} value={amount} onChange={setAmount} autoFocus={!payment} onEnter={() => void save()} />
      {!payment && left > 0 && (
        <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
          <button type="button" aria-pressed={Number(amount) === left} onClick={() => setAmount(String(left))} style={chip(Number(amount) === left)}>
            All {formatCurrency(left)}
          </button>
          {left >= 2 && (
            <button type="button" aria-pressed={Number(amount) === Math.round(left / 2)} onClick={() => setAmount(String(Math.round(left / 2)))} style={chip(Number(amount) === Math.round(left / 2))}>
              Half
            </button>
          )}
        </div>
      )}

      <span className="es-grp" style={{ display: "block", margin: "16px 0 8px" }}>
        Came in
      </span>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" aria-pressed={date === today} onClick={() => setDate(today)} style={chip(date === today)}>
          Today
        </button>
        <button type="button" aria-pressed={date === yesterday} onClick={() => setDate(yesterday)} style={chip(date === yesterday)}>
          Yesterday
        </button>
        <input
          type="date"
          value={date}
          max={today}
          onChange={(e) => setDate(e.target.value)}
          aria-label="Date received"
          className="es-mono"
          style={{ height: 32, border: "1px solid var(--rule)", borderRadius: 9, background: "transparent", color: "var(--ink-2)", padding: "0 8px", fontSize: 12 }}
        />
      </div>

      <span className="es-grp" style={{ display: "block", margin: "16px 0 8px" }}>
        By
      </span>
      <Segmented label="Payment method" value={method} onPick={setMethod} options={METHODS.map((m) => ({ value: m, label: METHOD_LABEL[m].toUpperCase() }))} />

      <Field label="Reference" value={reference} onChange={setReference} placeholder="UTR, cheque no. — optional" maxLength={120} />

      {error && <Said tone="err">{error}</Said>}
      <SheetActions>
        <Btn kind="ink" disabled={busy} onClick={() => void save()} style={{ flex: 1 }}>
          {payment ? "Save" : "Log payment"}
        </Btn>
        <Btn onClick={onCancel}>Cancel</Btn>
      </SheetActions>

      {payment && onDelete && (
        <div style={{ marginTop: 18, borderTop: "1px dashed var(--rule-2)", paddingTop: 4 }}>
          <ActionRow tone="danger" arrow={false} label={armed ? "Tap again to remove" : "Remove this payment"} onClick={() => (armed ? onDelete() : setArmed(true))} />
        </div>
      )}
      {!payment && left === 0 && <Note>This ledger is already paid in full.</Note>}
    </>
  );
}
