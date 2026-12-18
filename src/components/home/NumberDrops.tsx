"use client";

import { useEffect, useRef } from "react";
import { NumberRing } from "@/components/paper/NumberRing";

export interface DropRow {
  id: string;
  label: string;
  when: string;
  amount: string;
}

/**
 * The one moment the number moves: fixed costs have just been added, and
 * the daily figure drops from what it was to what is really yours, with the
 * payments that took it there listed one by one and the sum written out.
 * It plays once per account (the caller keeps the flag); under reduced
 * motion it is the finished page, with nothing moving.
 */
export function NumberDrops({
  symbol,
  today,
  daysInMonth,
  beforeFigure,
  afterFigure,
  before,
  after,
  rows,
  heading,
  total,
  sum,
  onLog,
  onClose,
}: {
  symbol: string;
  today: number;
  daysInMonth: number;
  /** The two daily numbers, grouped for the currency, no symbol. */
  beforeFigure: string;
  afterFigure: string;
  /** The same, with the symbol, for the sentence. */
  before: string;
  after: string;
  rows: DropRow[];
  /** "YOUR FIXED COSTS THIS MONTH" in the start month, else "STILL TO GO OUT THIS MONTH". */
  heading: string;
  total: string;
  /** The sum, written out: what the number is made of. */
  sum: string;
  onLog: () => void;
  onClose: () => void;
}) {
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    go.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="es-home es-drops" role="dialog" aria-modal="true" aria-label="Your number after fixed costs">
      <main className="es-drops-in">
        <p className="es-mono es-fr2-kick">TODAY · ADDING YOUR FIXED COSTS</p>
        <NumberRing p={today / daysInMonth} draw label={`${after} a day after fixed costs`}>
          <span className="es-display es-numring-num">
            <span className="es-numring-cur">{symbol}</span>
            <span className="es-drop-swap">
              <span className="es-drop-a">{beforeFigure}</span>
              <span className="es-drop-b">{afterFigure}</span>
            </span>
          </span>
          <span className="es-numring-cap">a day</span>
        </NumberRing>
        <p className="es-mono es-drops-line">
          {before} BEFORE FIXED COSTS → {after} AFTER
        </p>

        <div className="es-drops-card">
          <p className="es-mono es-fr2-cap">{heading}</p>
          <ul>
            {rows.map((r, i) => (
              <li key={r.id} className="es-drop-row" style={{ animationDelay: `${(0.7 + i * 0.7).toFixed(1)}s` }}>
                <span>
                  {r.label} <span className="es-drops-when">· {r.when}</span>
                </span>
                <span className="es-mono">{r.amount}</span>
              </li>
            ))}
          </ul>
          <div className="es-drops-total">
            <span>Total</span>
            <span className="es-mono">{total}</span>
          </div>
        </div>
        <p className="es-drops-sum">{sum}</p>
        <p className="es-fr2-help">Ones already paid this month are logged on their day, so nothing is counted twice.</p>
        <div className="es-drops-gap" />
        <button ref={go} type="button" className="es-btn es-press es-fr2-cta" onClick={onLog}>
          Log a spend
        </button>
        <button type="button" className="es-btn es-fr2-link es-drops-back" onClick={onClose}>
          Back to Today
        </button>
      </main>
    </div>
  );
}
