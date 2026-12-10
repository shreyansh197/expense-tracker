"use client";

import { useEffect, useState } from "react";
import { MonthRing } from "@/components/paper/MonthRing";
import { SPLASH_LANDED, splashHasLanded } from "@/components/app/LaunchSplash";

/**
 * The mark, kept: the month as a ring in Home's corner.
 *
 * It is where the launch splash lands — the ring that drew the month on
 * opening flies here and becomes this — so it stays hidden until that
 * moment (SPLASH_LANDED) and there is only ever one ring on screen. Paging
 * to another month redraws it: a past month is a closed ring, a month
 * still to come is all dots, this month has today's dot.
 */
export function MonthBadge({
  month,
  year,
  today,
  daysInMonth,
  size = 40,
}: {
  size?: number;
  month: number;
  year: number;
  today: number;
  daysInMonth: number;
}) {
  const [shown, setShown] = useState(() => splashHasLanded());
  useEffect(() => {
    if (shown) return;
    const on = () => setShown(true);
    window.addEventListener(SPLASH_LANDED, on);
    return () => window.removeEventListener(SPLASH_LANDED, on);
  }, [shown]);

  const now = new Date();
  const viewed = year * 12 + month;
  const current = now.getFullYear() * 12 + now.getMonth() + 1;
  const name = new Date(year, month - 1, 1).toLocaleString("en", { month: "long" });
  const p = viewed < current ? 1 : viewed > current ? 0 : today / daysInMonth;
  const label =
    viewed < current ? `${name}, complete` : viewed > current ? `${name}, not started` : `Day ${today} of ${daysInMonth}`;

  return (
    <span className="es-month-badge" data-es-mark-target="" data-shown={shown ? "" : undefined} style={{ flex: "none", display: "block" }}>
      <MonthRing p={p} size={size} today={viewed === current} label={label} />
    </span>
  );
}
