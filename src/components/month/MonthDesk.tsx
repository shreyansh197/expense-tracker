"use client";

import { useState } from "react";
import { subMoney } from "@/lib/money";
import { Stamp } from "@/components/paper/Stamp";
import type { Expense } from "@/types";
import type { MonthLedger } from "./useMonthLedger";
import { MonthHill } from "./MonthHill";
import { CategoryLedger } from "./CategoryLedger";
import { HadChose } from "./HadChose";
import { StoodOut } from "./StoodOut";
import { MonthRidge } from "./MonthRidge";

interface MonthDeskProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
  onPick: (expense: Expense, el: HTMLElement) => void;
  onPickMonth: (month: number, year: number) => void;
  /** A finished month: open its card. */
  onCard?: () => void;
}

/** 1 → "1st", 22 → "22nd": a date the way it is said. */
const ordinal = (n: number) => {
  const t = n % 100;
  const s = t >= 11 && t <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${s}`;
};

const card: React.CSSProperties = {
  background: "var(--card)",
  borderRadius: 28,
  padding: "18px 22px",
  boxSizing: "border-box",
  minWidth: 0,
};

function Figure({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      <span className="es-grp" style={tone ? { color: tone } : undefined}>
        {label}
      </span>
      <span className="es-mono" style={{ fontSize: 22, fontWeight: 600, color: tone ?? "var(--ink)" }}>
        {value}
      </span>
    </div>
  );
}

/**
 * Month's overview with an iPad's room: the hill across the top, then
 * where it went as one strip of categories you can tap, beside what the
 * month has to say. Under the fold, the same lists the phone has, two-up.
 *
 * Every figure here is the phone's own (the spine, the forecast, the
 * category ledger); this only lays them out for a wider page.
 */
export function MonthDesk({ ledger, formatCurrency, onPick, onPickMonth, onCard }: MonthDeskProps) {
  const { forecast, spine, budget, categories, colors, categoryName } = ledger;
  const [pick, setPick] = useState(0);
  const sel = categories[Math.min(pick, Math.max(0, categories.length - 1))];
  const free = subMoney(spine.headroom, spine.overBy);
  const ahead = forecast.remainingDays > 0;
  const spare = subMoney(budget, Math.round(forecast.projected));

  const selItems = sel ? ledger.expenses.filter((e) => e.category === sel.category && !e.deletedAt) : [];
  const biggest = selItems.reduce<Expense | null>((a, e) => (!a || e.amount > a.amount ? e : a), null);
  const tips = ledger.tips.slice(0, 2);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16, padding: "0 24px", marginTop: 18 }}>
      <section aria-label="Spending this month against the budget" className="es-fade" style={card}>
        <div style={{ display: "flex", gap: 28, alignItems: "flex-end", flexWrap: "wrap" }}>
          <Figure label="Spent" value={formatCurrency(forecast.spent)} />
          {spine.committedToCome > 0 && <Figure label="Still to come" value={formatCurrency(spine.committedToCome)} />}
          {budget > 0 && (
            <Figure label={free < 0 ? "Over" : "Free"} value={formatCurrency(Math.abs(free))} tone={free < 0 ? "var(--over)" : "var(--ok)"} />
          )}
          <span style={{ flex: 1 }} />
          {ahead && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
              <span className="es-grp">Heading for</span>
              <span className="es-display" style={{ fontSize: 34, lineHeight: 1, color: budget > 0 && spare < 0 ? "var(--over)" : "var(--ink)" }}>
                {formatCurrency(Math.round(forecast.projected))}
              </span>
              <span className="es-mono" style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
                likely {formatCurrency(Math.round(forecast.low))}–{formatCurrency(Math.round(forecast.high))}
                {budget > 0 && (spare >= 0 ? ` · ${formatCurrency(spare)} to spare` : ` · ${formatCurrency(-spare)} over`)}
              </span>
            </div>
          )}
          {/* Where "heading for" would be, a finished month offers its card. */}
          {!ahead && onCard && (
            <button
              type="button"
              className="es-btn es-press"
              onClick={onCard}
              style={{ height: 44, padding: "0 16px", borderRadius: 12, border: "1px solid var(--edge)", fontSize: 14, fontWeight: 650 }}
            >
              {ledger.label.split(" ")[0]}&apos;s card →
            </button>
          )}
        </div>
        <div style={{ marginTop: 14 }}>
          <MonthHill ledger={ledger} formatCurrency={formatCurrency} />
        </div>
      </section>

      <div style={{ display: "flex", gap: 16, alignItems: "stretch" }}>
        {sel && (
          <section aria-label="Where it went" className="es-fade" style={{ ...card, flex: 1.55, display: "flex", flexDirection: "column", gap: 12, animationDelay: ".06s" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span className="es-grp">Where it went · tap a strip</span>
              <span className="es-grp">{formatCurrency(forecast.spent)}</span>
            </div>
            <div role="radiogroup" aria-label="Categories" style={{ display: "flex", gap: 4, height: 64, overflowX: "auto" }}>
              {categories.map((c, i) => {
                const on = c === sel;
                return (
                  <button
                    key={c.category}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={`${categoryName(c.category)}, ${formatCurrency(c.total)}`}
                    className="es-btn es-press es-nopad"
                    onClick={() => setPick(i)}
                    style={{
                      flex: `${Math.max(c.share, 0.025)} 1 0`,
                      minWidth: 28,
                      borderRadius: 10,
                      background: colors[c.category] ?? "var(--ink-4)",
                      opacity: on ? 1 : 0.5,
                      boxShadow: on ? "0 0 0 3px var(--card), 0 0 0 5px var(--ink)" : "none",
                      transition: "opacity .2s, box-shadow .2s",
                    }}
                  />
                );
              })}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ width: 12, height: 12, borderRadius: 4, background: colors[sel.category] }} />
              <span className="es-display" style={{ fontSize: 26 }}>
                {categoryName(sel.category)}
              </span>
              <span className="es-mono" style={{ fontSize: 15, marginLeft: "auto" }}>
                {formatCurrency(sel.total)} · {Math.round(sel.share * 100)}%
              </span>
            </div>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: "var(--ink-2)" }}>
              {selItems.length} {selItems.length === 1 ? "entry" : "entries"}
              {sel.committed > 0 && `, ${formatCurrency(sel.committed)} of it recurring`}
              {biggest && selItems.length > 1 && `. The biggest: ${biggest.remark || categoryName(biggest.category)}, ${formatCurrency(biggest.amount)} on the ${ordinal(biggest.day)}`}.
            </p>
            <div style={{ height: 8, borderRadius: 4, background: "var(--rule-2)", overflow: "hidden" }}>
              <div
                style={{
                  height: 8,
                  borderRadius: 4,
                  width: `${Math.min(100, Math.round((sel.budgetUsed ?? sel.share) * 100))}%`,
                  background: sel.overBudget ? "var(--over)" : colors[sel.category],
                  transition: "width .35s cubic-bezier(.22,1,.36,1)",
                }}
              />
            </div>
            <span className="es-mono" style={{ fontSize: 11.5, color: sel.overBudget ? "var(--over)" : "var(--ink-3)" }}>
              {sel.budget
                ? sel.overBudget
                  ? `${formatCurrency(sel.total)} of a ${formatCurrency(sel.budget)} cap · ${formatCurrency(subMoney(sel.total, sel.budget))} over`
                  : `${formatCurrency(sel.total)} of a ${formatCurrency(sel.budget)} cap · ${formatCurrency(subMoney(sel.budget, sel.total))} left`
                : "No cap · the bar is its share of the month"}
            </span>
          </section>
        )}

        {tips.length > 0 && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
            {tips.map((t, i) =>
              i === 0 ? (
                <article key={t.id} className="es-fade" style={{ ...card, borderRadius: 24, flex: 1, position: "relative", display: "flex", flexDirection: "column", gap: 6, animationDelay: ".1s" }}>
                  <span style={{ position: "absolute", right: 14, top: 12 }}>
                    <Stamp kind="box" tilt={7} size={11} delay={0.5} style={{ color: t.good ? "var(--ok)" : "var(--over)" }}>
                      {t.good ? "GOOD" : "WATCH"}
                    </Stamp>
                  </span>
                  <strong style={{ fontSize: 16, paddingRight: 78, lineHeight: 1.3 }}>{t.headline}</strong>
                  {t.detail && <span style={{ fontSize: 13, lineHeight: 1.45, color: "var(--ink-3)" }}>{t.detail}</span>}
                </article>
              ) : (
                <article
                  key={t.id}
                  className="es-fade"
                  style={{ ...card, borderRadius: 24, flex: 1, background: "var(--ink)", color: "var(--paper)", display: "flex", flexDirection: "column", gap: 6, animationDelay: ".14s" }}
                >
                  <strong style={{ fontSize: 16, lineHeight: 1.3 }}>{t.headline}</strong>
                  {t.detail && <span style={{ fontSize: 13, lineHeight: 1.45, opacity: 0.78 }}>{t.detail}</span>}
                </article>
              ),
            )}
          </div>
        )}
      </div>

      {/* The phone's lists, side by side. They bring their own 24px
          gutters, which the column above already gives. */}
      <div className="es-month-desk-lists">
        <div>
          <CategoryLedger ledger={ledger} formatCurrency={formatCurrency} onPick={onPick} />
          <HadChose ledger={ledger} formatCurrency={formatCurrency} />
        </div>
        <div>
          <StoodOut ledger={ledger} formatCurrency={formatCurrency} onPick={onPick} />
          <MonthRidge ledger={ledger} formatCurrency={formatCurrency} onPick={onPickMonth} />
        </div>
      </div>
      <div style={{ height: 24 }} />
    </div>
  );
}
