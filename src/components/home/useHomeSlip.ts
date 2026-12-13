"use client";

import { useCallback, useEffect, useState } from "react";
import { useDexieQuery } from "@/hooks/useDexieQuery";
import { useSettings } from "@/hooks/useSettings";
import { db } from "@/lib/db";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { addMoney, subMoney, sumMoney } from "@/lib/money";
import type { Expense } from "@/types";

/**
 * At most one slip on Home at a time, and each one shows once.
 *
 *  - The month's recap, on the 1st–3rd: how last month closed. Closing the
 *    loop is what makes next month's number mean something.
 *  - The evening nudge, after the third thing logged: offered once, at the
 *    moment logging has become a thing this person does, not on day one.
 */
export type HomeSlip =
  | { kind: "recap"; key: string; month: number; year: number; label: string; spent: number; budget: number; diff: number; over: boolean }
  | { kind: "nudge"; key: string };

const RECAP_KEY = "expenstream-recap-seen";
const NUDGE_KEY = "expenstream-nudge-offered";
const RECAP_DAYS = 3;
const NUDGE_AFTER = 3;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: it will simply show again */
  }
}

/** Pure, for tests: which slip (if any) belongs on Home right now. */
export function pickSlip(input: {
  now: Date;
  recapSeen: string | null;
  nudgeOffered: string | null;
  nudgeOn: boolean;
  notificationsPossible: boolean;
  manualLogs: number;
  prev: { month: number; year: number; spent: number; count: number; budget: number };
}): HomeSlip | null {
  const { now, prev } = input;
  const key = `${prev.year}-${String(prev.month).padStart(2, "0")}`;
  if (now.getDate() <= RECAP_DAYS && input.recapSeen !== key && prev.count > 0 && prev.budget > 0) {
    const diff = subMoney(prev.budget, prev.spent);
    return {
      kind: "recap",
      key,
      month: prev.month,
      year: prev.year,
      label: new Date(prev.year, prev.month - 1, 1).toLocaleString("en", { month: "long" }),
      spent: prev.spent,
      budget: prev.budget,
      diff: Math.abs(diff),
      over: diff < 0,
    };
  }
  if (!input.nudgeOffered && !input.nudgeOn && input.notificationsPossible && input.manualLogs >= NUDGE_AFTER) {
    return { kind: "nudge", key: "nudge" };
  }
  return null;
}

export function useHomeSlip(expenses: Expense[]) {
  const { settings } = useSettings();
  const now = new Date();
  const pm = now.getMonth() === 0 ? 12 : now.getMonth();
  const py = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const wid = getActiveWorkspaceId();

  const prevRows = useDexieQuery(
    async () => {
      if (!wid) return { spent: 0, count: 0 };
      const rows = await db.expenses.where("[workspaceId+month+year]").equals([wid, pm, py]).toArray();
      const live = rows.filter((r) => !r.deletedAt);
      return { spent: sumMoney(live.map((r) => Number(r.amount))), count: live.length };
    },
    [wid, pm, py],
    { spent: 0, count: 0 },
  );

  // The budget that month had: its own override or the plan, plus what
  // rolled into it — the same rule the calculations use.
  const prevKey = `${py}-${String(pm).padStart(2, "0")}`;
  const ppm = pm === 1 ? 12 : pm - 1;
  const ppy = pm === 1 ? py - 1 : py;
  const override = settings.monthlyBudgets?.[prevKey];
  const base = override !== undefined && override > 0 ? override : settings.salary ?? 0;
  const carried = settings.rolloverEnabled
    ? Math.max(0, settings.rolloverHistory?.[`${ppy}-${String(ppm).padStart(2, "0")}`] ?? 0)
    : 0;
  const prevBudget = base > 0 ? addMoney(base, carried) : 0;

  // localStorage is only read after mount, so the server render and the
  // first client render agree.
  const [flags, setFlags] = useState<{ recap: string | null; nudge: string | null } | null>(null);
  useEffect(() => setFlags({ recap: read(RECAP_KEY), nudge: read(NUDGE_KEY) }), []);

  const slip = flags
    ? pickSlip({
        now,
        recapSeen: flags.recap,
        nudgeOffered: flags.nudge,
        nudgeOn: settings.notificationPrefs?.enabled ?? false,
        notificationsPossible:
          typeof window !== "undefined" &&
          "Notification" in window &&
          "serviceWorker" in navigator &&
          Notification.permission !== "denied",
        manualLogs: expenses.filter((e) => !e.recurringId && !e.deletedAt).length,
        prev: { month: pm, year: py, spent: prevRows.spent, count: prevRows.count, budget: prevBudget },
      })
    : null;

  const dismiss = useCallback((s: HomeSlip) => {
    if (s.kind === "recap") {
      write(RECAP_KEY, s.key);
      setFlags((f) => (f ? { ...f, recap: s.key } : f));
    } else {
      write(NUDGE_KEY, "1");
      setFlags((f) => (f ? { ...f, nudge: "1" } : f));
    }
  }, []);

  return { slip, dismiss };
}
