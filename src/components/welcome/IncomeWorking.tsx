"use client";

/**
 * The line under the income field, on the sign-in screen and in first run's
 * fallback question: nothing typed, it works an example through in muted ink
 * and says so ("E.G."); typed, it shows what is left of the month and the
 * daily number that makes. Both are the even share of the month from today
 * (see `startShare`), never a figure the person did not give.
 */
export function IncomeWorking({
  symbol,
  locale,
  monthName,
  typed,
  example,
}: {
  symbol: string;
  locale: string;
  monthName: string;
  /** The rest of the month and the daily number for what was typed; null while the field is empty. */
  typed: { rest: number; perDay: number } | null;
  /** The daily number for the example income. */
  example: number;
}) {
  const grouped = (n: number) => Math.round(n).toLocaleString(locale);
  const month = monthName.toUpperCase();
  return (
    <div
      className="es-mono"
      style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 16, paddingTop: 12, borderTop: "1px dashed var(--rule)", fontSize: 13 }}
    >
      {typed ? (
        <>
          <span style={{ color: "var(--ink-3)" }}>
            {symbol}
            {grouped(typed.rest)} FOR THE REST OF {month}
          </span>
          <span style={{ color: "var(--ink)", whiteSpace: "nowrap" }}>
            {symbol}
            {grouped(typed.perDay)} A DAY
          </span>
        </>
      ) : (
        <span style={{ color: "var(--ink-3)" }}>
          E.G. {symbol}
          {grouped(example)} A DAY FOR THE REST OF {month}
        </span>
      )}
    </div>
  );
}
