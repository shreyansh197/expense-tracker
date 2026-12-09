"use client";

import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/Toast";
import { useSettings } from "@/hooks/useSettings";
import { deleteExpenseRecord } from "@/hooks/useExpenses";
import { _getSnapshot, isSeeded } from "@/hooks/settingsStore";
import { getActiveWorkspaceId, isAuthenticated } from "@/lib/authClient";
import { db } from "@/lib/db";
import { onSyncPull, waitForFirstPull } from "@/lib/syncEngine";
import { planRepair, repairSummary } from "@/lib/settingsRepair";
import type { Expense } from "@/types";

/** Settle after a pull before looking, so a burst of pages is read once. */
const SETTLE_MS = 1500;

/**
 * Puts lost or doubled settings right without asking (lib/settingsRepair):
 * after the first pull, and after any later pull that brings in more entries.
 * Never before the phone has taken the account's settings — an empty phone
 * would otherwise "restore" everything on top of nothing.
 */
export function useSettingsRepair() {
  const { toast } = useToast();
  const { updateSettings } = useSettings();
  const latest = useRef({ toast, updateSettings });
  useEffect(() => {
    latest.current = { toast, updateSettings };
  });

  useEffect(() => {
    let alive = true;
    let running = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const run = async () => {
      if (running || !alive || !isAuthenticated() || !isSeeded()) return;
      const wid = getActiveWorkspaceId();
      if (!wid) return;
      running = true;
      try {
        const expenses = (await db.expenses.where("workspaceId").equals(wid).toArray()) as unknown as Expense[];
        const plan = planRepair(_getSnapshot(), expenses);
        if (!plan || !alive) return;
        if (Object.keys(plan.patch).length) await latest.current.updateSettings(plan.patch);
        for (const id of plan.deleteEntryIds) {
          try {
            await deleteExpenseRecord(id);
          } catch {
            /* tried again after the next pull */
          }
        }
        latest.current.toast(repairSummary(plan), "info");
      } catch {
        /* nothing changed; the next pull tries again */
      } finally {
        running = false;
      }
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void run(), SETTLE_MS);
    };

    void waitForFirstPull().then(soon);
    const off = onSyncPull(soon);
    return () => {
      alive = false;
      off();
      clearTimeout(timer);
    };
  }, []);
}
