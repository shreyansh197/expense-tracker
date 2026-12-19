import Link from "next/link";

/**
 * "How this number is worked out": the working behind the daily figure on a
 * ruled slip. The first row is what comes in each month (or the month's own
 * figure, when it has one); in the month the app started from today, a row
 * says what the days before today are taken to have used. The caller passes
 * money already formatted.
 */
export function NumberCalc({
  firstLabel,
  left,
  before,
  beforeLabel = "Used before today, about",
  spent,
  out,
  daysLeft,
  perDay,
  note,
  editHref,
}: {
  /** "Comes in each month", or "Set for December" when the month has a figure of its own. */
  firstLabel: string;
  left: string;
  /** Used before today, about: the even-share guess in the start month; left out when absent. */
  before?: string;
  /** The before row's label; in the start month with days logged, it names the part not logged. */
  beforeLabel?: string;
  /** Already spent this month; the row is left out when absent. */
  spent?: string;
  out: string;
  daysLeft: number;
  perDay: string;
  note: string;
  /** Where to change what comes in each month; the link is left out when absent. */
  editHref?: string;
}) {
  return (
    <div className="es-calc">
      <p className="es-mono es-calc-cap">HOW THIS NUMBER IS WORKED OUT</p>
      <dl className="es-mono">
        <div>
          <dt>{firstLabel}</dt>
          <dd>{left}</dd>
        </div>
        {before && (
          <div>
            <dt>{beforeLabel}</dt>
            <dd>{before}</dd>
          </div>
        )}
        {spent && (
          <div>
            <dt>Already spent</dt>
            <dd>{spent}</dd>
          </div>
        )}
        <div className="es-calc-out">
          <dt>Still to go out</dt>
          <dd>{out}</dd>
        </div>
        <div>
          <dt>Days left</dt>
          <dd>{daysLeft}</dd>
        </div>
        <div className="es-calc-total">
          <dt>Per day, for now</dt>
          <dd>{perDay}</dd>
        </div>
      </dl>
      <p className="es-calc-note">{note}</p>
      {editHref && (
        <Link
          href={editHref}
          style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontSize: 14, color: "var(--ink-2)", textDecoration: "underline", textUnderlineOffset: 3 }}
        >
          Change what comes in
        </Link>
      )}
    </div>
  );
}
