"use client";

import { useEffect, useRef } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useExpenses } from "@/hooks/useExpenses";
import { db } from "@/lib/db";
import { getActiveWorkspaceId } from "@/lib/authClient";
import { waitForFirstPull, getSyncCounters } from "@/lib/syncEngine";
import { occurrenceId } from "@/lib/recurringId";
import { getRecurringOccurrenceDays } from "@/lib/dayLedger";
import type { RecurringExpense } from "@/types";

const APPLIED_KEY = "expenstream-recurring-applied";

/**
 * Monthly rules keep the original `id:month:year` key so occurrences applied
 * before this change are not logged twice. Rules that fire more than once a
 * month (weekly, bi-weekly) need the day in the key.
 */
function getAppliedKey(r: RecurringExpense, day: number, month: number, year: number): string {
  return (r.frequency ?? "monthly") === "monthly" ? `${r.id}:${month}:${year}` : `${r.id}:${year}-${month}-${day}`;
}

function getAppliedSet(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = localStorage.getItem(APPLIED_KEY);
    if (raw) return new Set(JSON.parse(raw));
  } catch { /* ignore */ }
  return new Set();
}

function markApplied(key: string) {
  if (typeof window === "undefined") return;
  const set = getAppliedSet();
  set.add(key);
  localStorage.setItem(APPLIED_KEY, JSON.stringify([...set]));
}

// Module-level in-flight set: survives React remounts and StrictMode
// double-invocations. Prevents concurrent effect runs from both
// passing the IDB check and writing the same recurring expense twice.
const _inFlight = new Set<string>();

/** One payment the app logged by itself, for the screen to name it. */
export interface AutoLogged {
  recurringId: string;
  category: string;
  amount: number;
  remark: string;
  day: number;
}

/**
 * Logs recurring payments as they fall due. `onLogged` is told what was
 * written, so the screen can say so in its own voice ("Rent ₹25,000 logged
 * — it was due today") rather than a generic count nobody can act on.
 */
export function useRecurringExpenses(
  month: number,
  year: number,
  onLogged?: (items: AutoLogged[]) => void,
) {
  const { settings } = useSettings();
  const { addExpense, loading } = useExpenses(month, year);
  const onLoggedRef = useRef(onLogged);
  useEffect(() => { onLoggedRef.current = onLogged; }, [onLogged]);
  // Stable ref to addExpense so it never triggers the effect dependency
  const addExpenseRef = useRef(addExpense);
  useEffect(() => { addExpenseRef.current = addExpense; }, [addExpense]);

  useEffect(() => {
    if (loading) return;
    const recurring = settings.recurringExpenses || [];
    const active = recurring.filter((r: RecurringExpense) => r.active);
    if (active.length === 0) return;

    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    if (month !== currentMonth || year !== currentYear) return;

    const today = now.getDate();
    const applied = getAppliedSet();

    // One candidate per due occurrence: weekly/bi-weekly rules can fall on
    // several days, quarterly/annual ones only in some months.
    const candidates: { r: RecurringExpense; day: number; key: string }[] = [];
    for (const r of active) {
      for (const day of getRecurringOccurrenceDays(r, month, year)) {
        const key = getAppliedKey(r, day, month, year);
        if (day <= today && !applied.has(key) && !_inFlight.has(key)) candidates.push({ r, day, key });
      }
    }

    if (candidates.length === 0) return;

    // Claim all candidates atomically before any async work
    for (const { key } of candidates) {
      _inFlight.add(key);
    }

    (async () => {
      // Wait for the initial sync pull to complete before checking IDB.
      // This prevents creating duplicate recurring expenses on a fresh device
      // where IDB is empty but the server already has them.
      await waitForFirstPull();
      // Fixed ids only after a pull has really succeeded. If the gate opened
      // without one (offline at open), keep a random id: worst case a
      // duplicate, never an overwrite of an edited occurrence.
      const pulledOk = getSyncCounters().lastPullAt > 0;

      const logged: AutoLogged[] = [];
      for (const { r, day, key } of candidates) {
        try {
          // Re-entry from effect re-runs is blocked by _inFlight, so the key is
          // only marked applied once the expense exists. Marking it first (as
          // before) meant a failed write was never retried that month.

          // Authoritative IDB check — guards against a second device or tab
          // that already wrote the expense before our localStorage was set
          const wid = getActiveWorkspaceId();
          if (wid) {
            const freshExpenses = await db.expenses
              .where("[workspaceId+month+year]")
              .equals([wid, month, year])
              .toArray();

            const monthly = (r.frequency ?? "monthly") === "monthly";
            const alreadyExists = freshExpenses.some(
              (e) => e.recurringId === r.id && !e.deletedAt && (monthly || e.day === day)
            );

            if (alreadyExists) { markApplied(key); continue; }
          }

          await addExpenseRef.current(
            {
              category: r.category,
              amount: r.amount,
              day,
              month,
              year,
              remark: r.remark,
              isRecurring: true,
              recurringId: r.id,
            },
            // One occurrence, one id on every device: a second phone's copy is
            // an update of the first, not a duplicate.
            wid && pulledOk ? { id: await occurrenceId(wid, r.id, year, month, day) } : undefined,
          );
          markApplied(key);
          logged.push({ recurringId: r.id, category: r.category, amount: r.amount, remark: r.remark, day });
        } catch {
          // Not marked applied, so the next run retries this occurrence.
        } finally {
          _inFlight.delete(key);
        }
      }
      if (logged.length > 0) onLoggedRef.current?.(logged);
    })();
  // Intentionally omit `addExpense` and `expenses` — addExpense is accessed
  // via stable ref, and including `expenses` would re-fire after every IDB
  // write causing duplicates. `loading` is kept so we don't run before data loads.
  }, [settings.recurringExpenses, month, year, loading]);
}
