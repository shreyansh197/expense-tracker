"use client";

import { useState } from "react";
import { Btn, Field, Note, Sheet, SheetActions } from "@/components/you/parts";
import { MAX_ENTRY_AMOUNT } from "@/lib/entryLimits";
import { typedAmount } from "@/lib/money";

/**
 * Under Today's number in the start month, while the days before sign-up are
 * still an even-share guess: says so, and asks first run's question in a
 * small sheet. The answer replaces the guess (planStartMonth keeps it).
 */
export function StartEstimate({
  monthName,
  currencyLabel,
  onAnswer,
}: {
  monthName: string;
  currencyLabel: string;
  onAnswer: (spentSoFar: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const n = Number.parseFloat(value);
  const ok = Number.isFinite(n) && n >= 0 && n <= MAX_ENTRY_AMOUNT;
  const use = () => {
    if (!ok) return;
    onAnswer(n);
    setOpen(false);
  };
  return (
    <>
      <p data-es-estimate="" style={{ margin: "8px 0 0", fontSize: 13.5, lineHeight: 1.4, color: "var(--ink-3)" }}>
        An estimate.{" "}
        <button
          type="button"
          className="es-btn"
          onClick={() => {
            setValue("");
            setOpen(true);
          }}
          style={{ padding: "6px 0", minHeight: 32, font: "inherit", color: "var(--ink-2)", textDecoration: "underline", textUnderlineOffset: 3 }}
        >
          Say what has gone out since the 1st
        </button>
      </p>
      <Sheet open={open} onClose={() => setOpen(false)} title="Since the 1st" kicker={monthName.toUpperCase()}>
        <Field
          label={`Since the 1st of ${monthName}, about how much has gone out? In ${currencyLabel}.`}
          value={value}
          onChange={(v) => setValue(typedAmount(v, 8))}
          inputMode="decimal"
          placeholder="Not sure"
          autoFocus
          onEnter={use}
        />
        <Note>Bills included. It replaces the guess for the days before you started.</Note>
        <SheetActions>
          <Btn kind="ink" disabled={!ok} onClick={use} style={{ flex: 1 }}>
            Use this
          </Btn>
          <Btn onClick={() => setOpen(false)}>Not sure</Btn>
        </SheetActions>
      </Sheet>
    </>
  );
}
