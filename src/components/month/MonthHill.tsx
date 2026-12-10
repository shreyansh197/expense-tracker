"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { addMoney } from "@/lib/money";
import { getPlannedByDay, getPlannedTotal } from "@/lib/dayLedger";
import type { MonthLedger } from "./useMonthLedger";

interface MonthHillProps {
  ledger: MonthLedger;
  formatCurrency: (n: number) => string;
  /** The small one, for Today's month peek: no bill names, no day ticks. */
  compact?: boolean;
}

/** Width of whatever the chart sits in, so it is drawn to size and never
 *  stretched (stretched SVG text and strokes go thin one way and fat the other). */
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => setW(Math.round(el.getBoundingClientRect().width));
    set();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * The month as a hill: what has been spent, climbing day by day toward the
 * budget line.
 *
 * Solid is what happened. From today it carries on dotted — the forecast,
 * stepping up on the days a recurring bill lands (each one marked) — and
 * the faint wedge around it is the honest part: where the month is likely
 * to end, not a promise. A past month is all solid; a month not started is
 * the budget line and its bills.
 *
 * Drawn for the iPad, where there is room to read a shape; the phone keeps
 * its spine bar, which says the same in one line.
 */
export function MonthHill({ ledger, formatCurrency, compact = false }: MonthHillProps) {
  const { settings } = useSettings();
  const [box, width] = useWidth<HTMLDivElement>();
  const { month, year, daysInMonth, budget, forecast, expenses } = ledger;

  const model = useMemo(() => {
    const now = new Date();
    const viewed = year * 12 + month;
    const current = now.getFullYear() * 12 + now.getMonth() + 1;
    const today = viewed < current ? daysInMonth : viewed > current ? 0 : now.getDate();

    const byDay: number[] = Array.from({ length: daysInMonth + 1 }, () => 0);
    for (const e of expenses) {
      if (e.deletedAt || e.month !== month || e.year !== year || e.day < 1 || e.day > daysInMonth) continue;
      byDay[e.day] = addMoney(byDay[e.day], e.amount);
    }
    const spentLine: [number, number][] = [];
    let run = 0;
    for (let d = 1; d <= today; d++) {
      run = addMoney(run, byDay[d]);
      spentLine.push([d, run]);
    }

    // Bills still to come, from today (one due today and not yet logged
    // counts). The forecast steps up on each of their days; the rest of
    // the projection is spread evenly over the days left, so the dotted
    // line ends exactly on the "heading for" figure.
    const planned = today < daysInMonth ? getPlannedByDay(settings.recurringExpenses ?? [], expenses, month, year, Math.max(1, today)) : new Map();
    const left = daysInMonth - today;
    const perDay = left > 0 ? forecast.discretionaryToCome / left : 0;
    const fc: [number, number][] = [[Math.max(today, 1), run]];
    let v = run;
    const bills: { day: number; at: number; name: string }[] = [];
    for (let d = today + 1; d <= daysInMonth; d++) {
      const due = getPlannedTotal(planned.get(d)) + (d === today + 1 ? getPlannedTotal(planned.get(today)) : 0);
      v += perDay + due;
      fc.push([d, v]);
      const items = planned.get(d) ?? [];
      if (items.length) bills.push({ day: d, at: v, name: items[0].recurring.remark || ledger.categoryName(items[0].recurring.category) });
    }
    const top = Math.max(budget, forecast.high, v, run, 1) * 1.1;
    return { today, spentLine, fc: left > 0 ? fc : [], bills, top, end: v };
  }, [month, year, daysInMonth, budget, forecast.discretionaryToCome, forecast.high, expenses, settings.recurringExpenses, ledger]);

  const H = compact ? 120 : 250;
  const padTop = compact ? 8 : 20;
  const padBottom = compact ? 6 : 20;
  const W = Math.max(width, 120);
  const X = (d: number) => 8 + ((d - 1) / Math.max(1, daysInMonth - 1)) * (W - 16);
  const Y = (val: number) => H - padBottom - (val / model.top) * (H - padTop - padBottom);
  const base = H - padBottom;

  const path = (pts: [number, number][]) => pts.map(([d, val], i) => `${i ? "L" : "M"}${X(d).toFixed(1)} ${Y(val).toFixed(1)}`).join(" ");
  const line = model.spentLine.length ? path(model.spentLine) : "";
  const last = model.spentLine[model.spentLine.length - 1];
  const area = last ? `${line} L${X(last[0]).toFixed(1)} ${base} L${X(1).toFixed(1)} ${base} Z` : "";
  const fcLine = model.fc.length > 1 ? path(model.fc) : "";
  const from = model.fc[0];
  const cone =
    from && model.fc.length > 1
      ? `M${X(from[0]).toFixed(1)} ${Y(from[1]).toFixed(1)} L${X(daysInMonth).toFixed(1)} ${Y(forecast.high).toFixed(1)} L${X(daysInMonth).toFixed(1)} ${Y(forecast.low).toFixed(1)} Z`
      : "";

  const ticks = [1, 5, 10, 15, 20, 25, daysInMonth].filter((d) => !(model.today > 0 && model.today < daysInMonth && Math.abs(d - model.today) < 3 && d !== model.today));
  if (model.today > 0 && model.today < daysInMonth && !ticks.includes(model.today)) ticks.push(model.today);

  // Bill names that would print over each other: keep the first of a
  // crowd, mark the rest with their coin alone.
  const coins = labelCoins(
    model.bills.map((b) => ({ ...b, x: X(b.day), y: Y(b.at) })),
    compact,
  );

  const over = budget > 0 && model.end > budget;
  const description =
    model.today === 0
      ? `Nothing spent yet; ${formatCurrency(budget)} budget`
      : `Spent ${formatCurrency(last?.[1] ?? 0)} by the ${model.today}${model.fc.length > 1 ? `; heading for about ${formatCurrency(Math.round(forecast.projected))} by the ${daysInMonth}${budget > 0 ? (over ? `, over the ${formatCurrency(budget)} budget` : `, under the ${formatCurrency(budget)} budget`) : ""}` : ""}`;

  return (
    <div ref={box} style={{ width: "100%" }}>
      {width > 0 && (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={description} style={{ display: "block", overflow: "visible" }}>
          {budget > 0 && (
            <>
              <line x1={0} x2={W} y1={Y(budget)} y2={Y(budget)} stroke="var(--ink)" strokeWidth={1.5} strokeDasharray="6 6" />
              {!compact && (
                <text x={0} y={Y(budget) - 7} fontFamily="var(--font-geist-mono), monospace" fontSize={11} letterSpacing="0.08em" fill="var(--ink-3)">
                  BUDGET {formatCurrency(budget)}
                </text>
              )}
            </>
          )}
          {cone && <path d={cone} fill="var(--ink)" fillOpacity={0.07} />}
          {fcLine && <path d={fcLine} fill="none" stroke={over ? "var(--over)" : "var(--ink)"} strokeWidth={2} strokeDasharray="3 6" strokeLinecap="round" />}
          {area && <path d={area} fill="var(--ink)" fillOpacity={0.12} className="es-hill-area" />}
          {line && (
            <path d={line} fill="none" stroke="var(--ink)" strokeWidth={compact ? 2.5 : 3.5} strokeLinejoin="round" strokeLinecap="round" pathLength={1} className="es-hill-line" />
          )}
          {model.today > 0 && model.today < daysInMonth && last && (
            <>
              <line x1={X(model.today)} x2={X(model.today)} y1={padTop} y2={base} stroke="var(--ink)" strokeWidth={1} />
              <circle cx={X(model.today)} cy={Y(last[1])} r={compact ? 5 : 7} fill="var(--ink)" stroke="var(--card)" strokeWidth={3} />
            </>
          )}
          {coins.map((c) => (
            <g key={c.day}>
              <circle cx={c.x} cy={c.y} r={compact ? 4 : 6} fill="var(--card)" stroke="var(--ink)" strokeWidth={compact ? 1.8 : 2.2} />
              {c.label && (
                <text x={c.x} y={c.y + 20} textAnchor="middle" fontSize={10.5} fill="var(--ink-3)">
                  {c.name.length > 12 ? `${c.name.slice(0, 11)}…` : c.name}
                </text>
              )}
            </g>
          ))}
          {!compact &&
            ticks.map((d) => (
              <text
                key={d}
                x={X(d)}
                y={H}
                textAnchor="middle"
                fontFamily="var(--font-geist-mono), monospace"
                fontSize={10.5}
                fill={d === model.today ? "var(--ink)" : "var(--ink-3)"}
              >
                {d === model.today && model.today < daysInMonth ? "TODAY" : d}
              </text>
            ))}
        </svg>
      )}
    </div>
  );
}

/** Keep the first bill name of a crowd; the rest show their coin alone. */
function labelCoins<T extends { x: number }>(coins: T[], compact: boolean): (T & { label: boolean })[] {
  const out: (T & { label: boolean })[] = [];
  let lastLabel = -Infinity;
  for (const c of coins) {
    const label = !compact && c.x - lastLabel > 54;
    if (label) lastLabel = c.x;
    out.push({ ...c, label });
  }
  return out;
}
