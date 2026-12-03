"use client";

import { useCurrency } from "@/hooks/useCurrency";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";

interface BusinessKpiCardsProps {
  totalExpected: number;
  totalReceived: number;
  collectionPercent: number;
  activeCount: number;
  overdueCount: number;
  completedCount: number;
}

/**
 * Business summary — the same shape as the Home hero: one number (what has been
 * collected), its context (what is expected), one meter, one plain-language
 * status line, then the ledger counts as a quiet stat row. Replaces the former
 * grid of four coloured KPI tiles.
 */
export function BusinessKpiCards({
  totalExpected,
  totalReceived,
  collectionPercent,
  activeCount,
  overdueCount,
  completedCount,
}: BusinessKpiCardsProps) {
  const { formatCurrency } = useCurrency();
  const pct = Math.round(collectionPercent);
  const fill = Math.min(Math.max(collectionPercent, 0), 100) / 100;

  const status =
    overdueCount > 0
      ? { text: `${overdueCount} overdue — needs attention`, dot: "var(--danger)" }
      : collectionPercent >= 100
        ? { text: "Everything expected has been collected", dot: "var(--success)" }
        : collectionPercent >= 80
          ? { text: "On track", dot: "var(--success)" }
          : collectionPercent >= 50
            ? { text: "In progress", dot: "var(--biz-pending-text)" }
            : { text: "Most of what is expected is still outstanding", dot: "var(--warning)" };

  const stats: { label: string; value: number; tone?: string }[] = [
    { label: "Active", value: activeCount },
    { label: "Overdue", value: overdueCount, tone: overdueCount > 0 ? "var(--danger-text)" : undefined },
    { label: "Completed", value: completedCount },
  ];

  return (
    <section className="card p-5 sm:p-6" aria-label="Collection summary">
      <p className="text-[0.8125rem]" style={{ color: "var(--text-muted)" }}>
        Collected
      </p>
      <p className="text-hero-amount mt-2" style={{ color: "var(--text-primary)" }}>
        <AnimatedNumber value={totalReceived} format={formatCurrency} duration={450} />
      </p>

      <div className="mt-5">
        <div className="mb-2 flex items-baseline justify-between gap-3 text-[0.8125rem]">
          <span style={{ color: "var(--text-muted)" }}>
            of{" "}
            <span className="font-numeric font-medium" style={{ color: "var(--text-secondary)" }}>
              {formatCurrency(totalExpected)}
            </span>{" "}
            expected
          </span>
          <span className="font-numeric font-medium" style={{ color: "var(--text-secondary)" }}>
            {pct}%
          </span>
        </div>
        <div
          className="meter-track h-2 w-full"
          style={{ background: "var(--surface-secondary)" }}
          role="progressbar"
          aria-valuenow={Math.min(pct, 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Collected ${pct}% of ${formatCurrency(totalExpected)} expected`}
        >
          <div
            className="meter-fill rounded-full"
            style={{ "--fill": fill, background: "var(--biz-accent)" } as React.CSSProperties}
          />
        </div>
      </div>

      <p className="mt-3.5 flex items-start gap-2 text-[0.8125rem] leading-snug" style={{ color: "var(--text-secondary)" }}>
        <span className="mt-[0.4em] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: status.dot }} aria-hidden="true" />
        <span>{status.text}</span>
      </p>

      <dl
        className="mt-5 grid grid-cols-3 divide-x border-t pt-4"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={i === 0 ? "pr-4" : "px-4"}
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <dt className="text-xs" style={{ color: "var(--text-muted)" }}>
              {s.label}
            </dt>
            <dd className="text-amount-md mt-1 font-numeric" style={{ color: s.tone ?? "var(--text-primary)" }}>
              {s.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
