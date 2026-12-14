"use client";

import { useState } from "react";
import { Btn } from "@/components/you/parts";
import { monthName, planChoices, type PlanChoice, type PlanState } from "@/lib/wishlist";
import type { RecurringExpense, WishItem } from "@/types";

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/**
 * "Save up for it": the choice under a wish's answer. Pick how many months,
 * see what goes by each month and what it does to today's figure, start.
 */
export function SaveUp({
  rest,
  remainingDays,
  money,
  onStart,
}: {
  rest: number;
  remainingDays: number;
  money: (n: number) => string;
  onStart: (c: PlanChoice) => Promise<void> | void;
}) {
  const choices = planChoices(rest);
  const [months, setMonths] = useState(() => (choices.find((c) => c.months === 3) ?? choices[choices.length - 1])?.months ?? 1);
  const [busy, setBusy] = useState(false);
  const chosen = choices.find((c) => c.months === months) ?? choices[0];
  if (!chosen) return null;
  // The share is logged today, so it comes out of the days left this month.
  const perDay = chosen.perMonth / Math.max(1, remainingDays + 1);

  return (
    <section aria-label="Save up for it" style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 16 }}>
      <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
        OR SAVE UP FOR IT
      </p>
      <div role="radiogroup" aria-label="Over how many months" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {choices.map((c) => (
          <button
            key={c.months}
            type="button"
            role="radio"
            aria-checked={c.months === months}
            className="es-btn es-press"
            onClick={() => setMonths(c.months)}
            style={{
              padding: "8px 12px",
              borderRadius: 12,
              fontSize: 13.5,
              fontWeight: 600,
              background: c.months === months ? "var(--ink)" : "color-mix(in srgb, var(--ink) 7%, transparent)",
              color: c.months === months ? "var(--paper)" : "var(--ink)",
            }}
          >
            {c.months === 1 ? "1 month" : `${c.months} months`}
          </button>
        ))}
      </div>
      <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45 }}>
        <strong style={{ fontWeight: 650 }}>{money(chosen.perMonth)}</strong> goes by today and on the {ordinal(Math.min(new Date().getDate(), 28))} of
        each month — paid for in <strong style={{ fontWeight: 650 }}>{monthName(chosen.by)}</strong>.{" "}
        <span style={{ color: "var(--ink-3)" }}>Today&apos;s figure drops by about {money(perDay)} a day while it does.</span>
      </p>
      <Btn
        kind="ink"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onStart(chosen);
          } finally {
            setBusy(false);
          }
        }}
      >
        Start putting it by
      </Btn>
    </section>
  );
}

/** A wish being saved up for: how far along, and what to do next. */
export function PlanTicket({
  item,
  state,
  payment,
  money,
  onBuyNow,
  onDone,
  onPause,
  onResume,
  onGiveBack,
}: {
  item: WishItem;
  state: PlanState;
  payment: RecurringExpense | undefined;
  money: (n: number) => string;
  onBuyNow: () => void;
  onDone: () => void;
  onPause: () => void;
  onResume: () => void;
  onGiveBack: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const pct = Math.min(100, Math.round((state.saved / Math.max(item.amount, 0.01)) * 100));
  const by = (() => {
    if (state.paid || state.sharesLeft <= 0 || !payment) return null;
    const now = new Date();
    // The next share falls this month if its day is still ahead, else next month.
    const first = payment.day > now.getDate() ? 0 : 1;
    const d = new Date(now.getFullYear(), now.getMonth() + first + state.sharesLeft - 1, 1);
    return monthName({ month: d.getMonth() + 1, year: d.getFullYear() });
  })();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ borderRadius: 6, background: "var(--ticket, var(--card))", padding: "16px 18px", boxShadow: "0 1px 0 var(--rule-2)" }}>
        <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: state.paid ? "var(--ok)" : "var(--ink-3)" }}>
          {state.paid ? "PAID FOR" : state.paused ? "PUTTING IT BY · PAUSED" : "PUTTING IT BY"}
        </p>
        <p className="es-display" style={{ margin: "8px 0 2px", fontSize: 30, letterSpacing: "-0.8px", lineHeight: 1 }}>
          {money(state.saved)}
          <span style={{ fontSize: 15, fontWeight: 600, color: "var(--ink-3)", letterSpacing: 0 }}> of {money(item.amount)}</span>
        </p>
        <div
          role="progressbar"
          aria-label="Put by so far"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct}
          style={{ height: 10, borderRadius: 5, margin: "12px 0 10px", overflow: "hidden", background: "color-mix(in srgb, var(--ink) 10%, transparent)" }}
        >
          <span style={{ display: "block", height: "100%", width: `${pct}%`, borderRadius: 5, background: state.paid ? "var(--ok)" : "var(--ink)" }} />
        </div>
        <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45 }}>
          {state.paid
            ? "All of it is put by. It's yours — go and get it."
            : state.paused
              ? `Paused. ${money(state.rest)} still to go.`
              : `${money(payment?.amount ?? 0)} goes by on the ${ordinal(payment?.day ?? 1)} of each month${by ? ` — paid for in ${by}` : ""}. ${money(state.rest)} to go.`}
        </p>
      </div>

      {confirm ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.45 }}>
            The {money(state.saved)} goes back into the months it came from, as if it was never put by. {item.name} stays on your wishlist.
          </p>
          <div style={{ display: "flex", gap: 8 }}>
            <Btn kind="ink" onClick={onGiveBack} style={{ flex: 1 }}>
              Give it back
            </Btn>
            <Btn onClick={() => setConfirm(false)}>Keep saving</Btn>
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {state.paid ? (
            <Btn kind="ink" onClick={onDone} style={{ flex: 1 }}>
              I&apos;ve bought it
            </Btn>
          ) : (
            <>
              <Btn kind="ink" onClick={onBuyNow} style={{ flex: 1 }} aria-label={`Buy it now, logging the ${money(state.rest)} still to go`}>
                Buy it now
              </Btn>
              {state.paused ? <Btn onClick={onResume}>Resume</Btn> : <Btn onClick={onPause}>Pause</Btn>}
            </>
          )}
          {state.saved > 0 && !state.paid && <Btn onClick={() => setConfirm(true)}>Give it back</Btn>}
        </div>
      )}
    </div>
  );
}
