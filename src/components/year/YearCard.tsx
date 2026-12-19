"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { Fold } from "@/components/paper/Fold";
import { Btn } from "@/components/you/parts";
import { useAllExpenses } from "@/hooks/useAllExpenses";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { useLayoutTier } from "@/hooks/useLayoutTier";
import { resolveMonthBudgetFor } from "@/lib/onboarding";
import { reviewYear, type YearMonth } from "@/lib/yearReview";
import { shareCard } from "@/lib/shareCard";
import "@/components/paper/paper.css";
import "@/components/paper/folds.css";

/** Seconds between one sheet going and the next. */
const STAGGER = 0.5;
/** How long one sheet takes to go over the top. */
const FLIP = 0.9;

/**
 * The year, on paper.
 *
 * Unlike the month card, nothing is shown at once. The months tear off a
 * tear-off calendar one at a time — each sheet with its own days as dots,
 * so a bad September is visible before a figure is read — and only when the
 * last one has gone does the number arrive, with the one fold kept for this
 * card alone: the balloon. It plays once; "Again" plays it again.
 */
export function YearCard({ year }: { year: number }) {
  const all = useAllExpenses();
  const { settings } = useSettings();
  const { formatCurrency } = useCurrency();
  const [take, setTake] = useState(0);
  const [said, setSaid] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const roomy = useLayoutTier() !== "phone";

  const review = useMemo(
    () => (all ? reviewYear(all, year, (m) => resolveMonthBudgetFor(settings, m, year, all)) : null),
    [all, year, settings],
  );

  const now = new Date();
  const lastMonth = year < now.getFullYear() ? 12 : year === now.getFullYear() ? now.getMonth() + 1 : 0;
  const months = review ? review.months.slice(0, lastMonth) : [];
  const reveal = months.length * STAGGER + FLIP;
  const money = (n: number) => formatCurrency(Math.round(Math.abs(n)));
  const isSoFar = year === now.getFullYear();
  const leftLabel = review && review.leftOver < 0 ? "OVER IN ALL" : "LEFT OVER";

  const share = async () => {
    if (!review) return;
    setSharing(true);
    setSaid(null);
    try {
      const outcome = await shareCard(
        {
          kind: "year",
          year,
          daysWritten: review.daysWritten,
          longestRun: review.longestRun,
          monthsHeld: review.monthsHeld,
          monthsCounted: review.monthsCounted,
          leftOver: money(review.leftOver),
          leftOverLabel: leftLabel,
          months: review.months.map((m) => ({ short: m.name.slice(0, 1), over: !m.held, counted: m.counted })),
        },
        `expenstream-${year}.png`,
        `${year}, on paper.`,
      );
      if (outcome === "saved") setSaid("Saved the picture.");
    } catch (err) {
      setSaid(err instanceof Error ? err.message : "Could not make the picture.");
    } finally {
      setSharing(false);
    }
  };

  if (!review) {
    return (
      <p role="status" className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)", textAlign: "center", marginTop: 60 }}>
        READING THE YEAR
      </p>
    );
  }

  if (months.length === 0 || review.months.every((m) => !m.logged)) {
    return (
      <div style={{ marginTop: 40 }}>
        <p className="es-display" style={{ fontSize: 28, margin: 0, letterSpacing: "-0.8px" }}>
          Nothing written down in {year}.
        </p>
        <p style={{ fontSize: 14, color: "var(--ink-3)" }}>The card fills in as the months do.</p>
      </div>
    );
  }

  return (
    <div className="es-year-layout" key={take}>
    <div className="es-year-card" style={{ width: "100%", maxWidth: 380, margin: "0 auto" }}>
      <div style={{ transform: "rotate(1deg)", filter: "drop-shadow(0 3px 0 rgba(42,39,33,.14))" }}>
        <div className="es-tear-top" />
        <div style={{ background: "var(--card)", padding: "4px 16px 0" }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", padding: "0 2px 10px" }}>
            <span className="es-display" style={{ fontSize: 44, lineHeight: 1, letterSpacing: "-1.5px" }}>
              {year}
            </span>
            <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
              {isSoFar ? "THE YEAR SO FAR" : "A YEAR ON PAPER"}
            </span>
          </div>

          <div className="es-year-stage" aria-hidden="true">
            <span className="es-year-ring" style={{ left: "28%" }} />
            <span className="es-year-ring" style={{ right: "28%" }} />
            <div
              className="es-year-reveal"
              style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, ["--reveal-delay" as string]: `${reveal}s` } as CSSProperties}
            >
              <Fold kind="balloon" size={96} popper delay={reveal} />
              <span className="es-display" style={{ fontSize: 52, lineHeight: 1, letterSpacing: "-2px", marginTop: 4 }}>
                {review.daysWritten}
              </span>
              <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)" }}>
                DAYS YOU WROTE IT DOWN
              </span>
            </div>
            {/* The last month first in the markup, so January sits on top and goes first. */}
            {[...months].reverse().map((m) => (
              <Sheet key={m.month} m={m} year={year} delay={(m.month - 1) * STAGGER} money={money} current={isSoFar && m.month === lastMonth} />
            ))}
          </div>

          <div
            className="es-year-reveal"
            style={{ display: "flex", gap: 8, padding: "16px 2px 4px", ["--reveal-delay" as string]: `${reveal + 0.35}s` } as CSSProperties}
          >
            <Stat value={String(review.longestRun)} label="LONGEST RUN" />
            <Stat value={`${review.monthsHeld} of ${review.monthsCounted}`} label="MONTHS UNDER" />
            <Stat value={money(review.leftOver)} label={leftLabel} ink={review.leftOver < 0 ? "var(--over)" : "var(--ok)"} wide />
          </div>
          {/* Read aloud once, plainly, instead of twelve sheets of dots. */}
          <p className="es-sr-only">
            {year}: {review.daysWritten} days written down, longest run {review.longestRun} days, {review.monthsHeld} of {review.monthsCounted} months under budget,{" "}
            {money(review.leftOver)} {leftLabel.toLowerCase()}.
          </p>
        </div>
        <div style={{ background: "var(--card)", height: 12 }} />
        <div className="es-tear-bottom" />
      </div>

      <div className="es-year-reveal" style={{ ["--reveal-delay" as string]: `${reveal + 0.6}s`, marginTop: 18, display: "flex", gap: 10 } as CSSProperties}>
        <Btn kind="ink" onClick={() => void share()} disabled={sharing} style={{ flex: 1 }}>
          {sharing ? "Drawing it…" : "Share the card"}
        </Btn>
        <Btn onClick={() => setTake((t) => t + 1)} label="Play the year again">
          Again
        </Btn>
      </div>
      {said && (
        <p role="status" style={{ margin: "10px 0 0", fontSize: 13, textAlign: "center", color: "var(--ink-3)" }}>
          {said}
        </p>
      )}
      {isSoFar && (
        <p style={{ margin: "14px 4px 0", fontSize: 12.5, color: "var(--ink-3)", textAlign: "center" }}>
          {now.toLocaleString("en", { month: "long" })} is still going, so it is not counted yet.
        </p>
      )}
    </div>
    {roomy && <MonthList months={months} money={money} current={isSoFar ? lastMonth : 0} delay={reveal + 0.9} />}
    </div>
  );
}

/** The twelve months as lines to read: on an iPad, beside or under the card. */
function MonthList({ months, money, current, delay }: { months: YearMonth[]; money: (n: number) => string; current: number; delay: number }) {
  return (
    <section className="es-year-list es-year-reveal" aria-label="Month by month" style={{ ["--reveal-delay" as string]: `${delay}s` } as CSSProperties}>
      <div className="es-tear-top" />
      <div style={{ background: "var(--card)", padding: "4px 18px 14px" }}>
        <p className="es-mono" style={{ margin: "0 0 4px", fontSize: 11, color: "var(--ink-3)" }}>
          MONTH BY MONTH
        </p>
        <div className="es-year-rows">
          {months.map((m) => {
            const now = m.month === current;
            const ink = now || !m.logged ? "var(--ink-3)" : m.held ? "var(--ok)" : "var(--over)";
            return (
              <p key={m.month} style={{ breakInside: "avoid", display: "flex", alignItems: "baseline", gap: 10, margin: 0, padding: "9px 0", borderBottom: "1px dashed var(--rule-2)", fontSize: 14.5 }}>
                <span style={{ flex: 1, fontWeight: 600 }}>{m.name}</span>
                <span className="es-mono" style={{ fontSize: 13, color: ink, whiteSpace: "nowrap", flex: "none" }}>
                  {!m.logged ? "—" : now ? `${money(m.spent)} so far` : m.held ? `+${money(m.diff)}` : `−${money(m.diff)}`}
                </span>
              </p>
            );
          })}
        </div>
      </div>
      <div className="es-tear-bottom" />
    </section>
  );
}

function Sheet({ m, year, delay, money, current }: { m: YearMonth; year: number; delay: number; money: (n: number) => string; current: boolean }) {
  const tag = current ? "SO FAR" : !m.logged ? "—" : m.held ? "UNDER" : "OVER";
  const ink = current || !m.logged ? "var(--ink-3)" : m.held ? "var(--ok)" : "var(--over)";
  const line = !m.logged ? "nothing logged" : current ? `${money(m.spent)} so far` : m.held ? `${money(m.diff)} spare` : `${money(m.diff)} over`;
  return (
    <div className="es-year-sheet" style={{ ["--sheet-delay" as string]: `${delay}s` } as CSSProperties}>
      <div className="es-year-perf" />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
        <span className="es-mono" style={{ fontSize: 11, color: "var(--ink-4)" }}>
          {year}
        </span>
        <span className="es-mono" style={{ fontSize: 11, padding: "3px 7px", border: `1.5px solid ${ink}`, borderRadius: 6, color: ink }}>
          {tag}
        </span>
      </div>
      <span className="es-display" style={{ fontSize: 34, lineHeight: 1, letterSpacing: "-0.5px" }}>
        {m.name.toUpperCase()}
      </span>
      <div className="es-year-grid">
        {m.days.map((d, i) => (
          <span key={i} style={{ background: d === "over" ? "var(--over)" : d === "under" ? "var(--ink-2)" : "var(--year-pale)" }} />
        ))}
      </div>
      <span className="es-mono" style={{ fontSize: 11, color: ink }}>
        {line}
      </span>
    </div>
  );
}

function Stat({ value, label, ink, wide }: { value: string; label: string; ink?: string; wide?: boolean }) {
  return (
    <div style={{ flex: wide ? 1.2 : 1, minWidth: 0 }}>
      <div className="es-display" style={{ fontSize: 21, color: ink ?? "var(--ink)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
        {value}
      </div>
      <div className="es-mono" style={{ fontSize: 11, color: "var(--ink-3)", marginTop: 3 }}>
        {label}
      </div>
    </div>
  );
}
