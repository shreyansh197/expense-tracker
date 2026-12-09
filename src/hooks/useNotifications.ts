"use client";

import { useEffect, useRef } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useToast } from "@/components/ui/Toast";
import { useCalculationsContext } from "@/contexts/CalculationsContext";
import { subscribeToPush, unsubscribeFromPush } from "@/lib/pushSubscription";
import { evaluateSmartNudges, markNudgeSent } from "@/lib/smartNudges";
import { getSpendingStreak } from "@/lib/calculations";
import { buildCategoryMap } from "@/lib/categories";
import { forecastMonth, getMonthSpine } from "@/lib/monthModel";
import { moneyText } from "@/lib/notificationDigest";
import type { Expense, NotificationPrefs } from "@/types";

/** Pre-v2 in-tab alert ledger; cleared once, nothing reads it any more. */
const LEGACY_BUDGET_ALERT_KEY = "expenstream-last-budget-alert";

/**
 * useNotifications — coordinates notifications from the Home screen.
 *
 * 1. Push subscription lifecycle (subscribe/unsubscribe on the prefs toggle).
 *    Every scheduled message — evening reminder, weekly digest, budget
 *    alerts, the morning per-day figure, bill reminders — is composed on the
 *    server from the same month model the app draws, and budget alerts are
 *    sent at most once per month each (see /api/push/send).
 * 2. Budget alerts used to fire here, in-tab, against whichever month Home
 *    was *showing* — so paging back to a month you'd already been warned
 *    about warned you again. They no longer fire client-side at all.
 * 3. The two in-tab helpers that remain (the permission prompt and smart
 *    nudges) only look at the real current month.
 */
export function useNotifications(month: number, year: number, expenses?: Expense[]) {
  const { settings, updateSettings } = useSettings();
  const { budgetUsedPercent, effectiveBudget } = useCalculationsContext();
  const now = new Date();
  // Home can be paged to any month; alerts only ever concern this one.
  const isCurrentMonth = month === now.getMonth() + 1 && year === now.getFullYear();
  const currency = settings.currency || "INR";
  const subscribedRef = useRef(false);
  const nudgeCheckedRef = useRef("");
  const notifPromptShownRef = useRef(false);
  const { toast } = useToast();

  const prefs = settings.notificationPrefs as Partial<NotificationPrefs> | undefined;

  // Manage Web Push subscription based on notification prefs
  useEffect(() => {
    const enabled = prefs?.enabled ?? false;

    if (enabled && !subscribedRef.current) {
      subscribeToPush().then((ok) => {
        subscribedRef.current = ok;
        if (ok) {
          console.log("[notifications] Push subscription active");
          // Auto-detect timezone on first subscription if not already saved.
          // Quiet hours (Sprint 3.2) default to the same timezone so the
          // window is ready to go the moment the user turns it on.
          const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
          if (tz && (!prefs?.timezone || !prefs?.quietHoursTimezone)) {
            updateSettings({
              notificationPrefs: {
                ...(prefs ?? {}),
                timezone: prefs?.timezone ?? tz,
                quietHoursTimezone: prefs?.quietHoursTimezone ?? tz,
              } as NotificationPrefs,
            }).catch(() => {});
          }
        }
      });
    } else if (!enabled && subscribedRef.current) {
      unsubscribeFromPush().then(() => {
        subscribedRef.current = false;
        console.log("[notifications] Push subscription removed");
      });
    }
  }, [prefs?.enabled, prefs, updateSettings]);

  useEffect(() => {
    try { localStorage.removeItem(LEGACY_BUDGET_ALERT_KEY); } catch { /* storage unavailable */ }
  }, []);

  // Contextual notification permission prompt at 70% budget
  useEffect(() => {
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "default") return;
    if (!isCurrentMonth || budgetUsedPercent < 70) return;
    if (notifPromptShownRef.current) return;
    if (localStorage.getItem("expenstream-notif-prompt-shown")) return;

    notifPromptShownRef.current = true;
    localStorage.setItem("expenstream-notif-prompt-shown", "1");
    toast(
      `${Math.floor(budgetUsedPercent)}% of this month's budget is spent. Turn on notifications to hear before it goes over.`,
      "info",
      {
        label: "Enable",
        onClick: () => {
          Notification.requestPermission().catch(() => {});
        },
      }
    );
  }, [budgetUsedPercent, isCurrentMonth, toast]);

  // Smart nudges (in-tab, max 3/week)
  useEffect(() => {
    const smartEnabled = (prefs as { smartNudges?: boolean } | undefined)?.smartNudges;
    if (!smartEnabled || !isCurrentMonth || !expenses || expenses.length < 10) return;
    if (typeof Notification === "undefined" || Notification.permission !== "granted") return;

    // Only check once per hour
    const hourKey = `${new Date().toISOString().slice(0, 13)}`;
    if (nudgeCheckedRef.current === hourKey) return;
    nudgeCheckedRef.current = hourKey;

    const catMap = buildCategoryMap(settings.customCategories ?? [], settings.hiddenDefaults ?? []);
    const categoryLabels: Record<string, string> = {};
    for (const [id, meta] of Object.entries(catMap)) {
      categoryLabels[id] = meta.label;
    }

    const streak = getSpendingStreak(expenses);
    // "Left" means after the bills still due this month, as on the Month screen.
    const f = forecastMonth({ expenses, recurring: settings.recurringExpenses ?? [], month, year });
    const headroom = getMonthSpine(effectiveBudget, f.spent, f.committedToCome, f.remainingDays).headroom;
    const nudge = evaluateSmartNudges({
      allExpenses: expenses,
      budgetRemaining: headroom,
      currentStreak: streak,
      categoryLabels,
      formatCurrency: (n: number) => moneyText(n, currency),
    });

    if (nudge) {
      new Notification("ExpenStream", {
        body: nudge.body,
        icon: "/icons/icon-192.png",
        tag: nudge.id,
        silent: false,
      });
      markNudgeSent(nudge.id);
    }
  }, [prefs, isCurrentMonth, expenses, settings.customCategories, settings.hiddenDefaults, settings.recurringExpenses, effectiveBudget, month, year, currency]);
}
