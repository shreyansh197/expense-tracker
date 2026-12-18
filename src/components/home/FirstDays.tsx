import { NumberRing } from "@/components/paper/NumberRing";
import type { ReactNode } from "react";
import { sumMoney } from "@/lib/money";

/**
 * Today in its first days: the daily number in the month's ring, what it is
 * before or after the fixed costs, and where the month stands. It stands in
 * for the odometer and calendar until the first spend is written down.
 */
export function FirstDaysHero({
  figure,
  symbol,
  negative,
  today,
  daysInMonth,
  daysLeft,
  caption,
  note,
  draw,
}: {
  /** The daily number, already grouped for the currency. */
  figure: string;
  symbol: string;
  negative: boolean;
  today: number;
  daysInMonth: number;
  daysLeft: number;
  /** "before EMI, SIP and rent" or "after EMI and SIP". */
  caption: string;
  note?: string;
  draw?: boolean;
}) {
  return (
    <div className="es-firstdays">
      <NumberRing p={today / daysInMonth} draw={draw} label={`${negative ? "minus " : ""}${symbol}${figure} a day, ${caption}`}>
        <span className="es-display es-numring-num" style={{ color: negative ? "var(--over)" : "var(--ink)" }}>
          <span className="es-numring-cur">
            {negative ? "−" : ""}
            {symbol}
          </span>
          {figure}
        </span>
        <span className="es-numring-cap">a day</span>
      </NumberRing>
      <p className="es-firstdays-caption">{caption}</p>
      <div className="es-mono es-firstdays-row">
        <span>
          DAY {today} OF {daysInMonth}
        </span>
        <span>{daysLeft} LEFT</span>
      </div>
      {note && <p className="es-firstdays-note">{note}</p>}
    </div>
  );
}

/** "₹12,000 EMI and ₹5,000 SIP come off first. The rest is your number." and the stamp. */
export function AllSetNote({ children }: { children: ReactNode }) {
  return (
    <div className="es-allset">
      <p>{children}</p>
      <span className="es-mono es-allset-stamp" aria-hidden="true">
        ALL
        <br />
        SET
      </span>
    </div>
  );
}

/**
 * Today's receipt before anything is on it: three made-up lines labelled as
 * such while setup is open, then an empty slip that says where the first
 * spend prints.
 */
export function FirstReceipt({
  example,
  money,
}: {
  example: { lines: { what: string; category: string; amount: number }[]; left: number } | null;
  money: (n: number) => string;
}) {
  if (example) {
    return (
      <section className="es-firstrec" aria-label="Today's receipt, an example">
        <div className="es-firstrec-head es-mono">
          <span>TODAY&apos;S RECEIPT</span>
          <span>EXAMPLE, NOT YOURS</span>
        </div>
        <ul>
          {example.lines.map((l) => (
            <li key={l.what}>
              <span>
                {l.what} <span className="es-firstrec-cat">· {l.category}</span>
              </span>
              <span className="es-mono">{money(l.amount)}</span>
            </li>
          ))}
        </ul>
        <div className="es-firstrec-left">
          <span className="es-mono">SPENT TODAY</span>
          <span className="es-display">{money(sumMoney(example.lines.map((l) => l.amount)))}</span>
        </div>
        <p className="es-firstrec-foot">Every spend you log prints here. Your number then shares what is left over the days to come. Nothing logged yet today.</p>
      </section>
    );
  }
  return (
    <section className="es-firstrec es-firstrec-empty" aria-label="Today's receipt">
      <p className="es-mono es-firstrec-title">TODAY&apos;S RECEIPT</p>
      <p className="es-firstrec-none">Nothing logged yet today.</p>
      <div className="es-firstrec-first es-mono">
        <span>YOUR FIRST SPEND PRINTS HERE</span>
        <span>{money(0)}</span>
      </div>
    </section>
  );
}
