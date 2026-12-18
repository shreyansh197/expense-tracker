"use client";

import { detectInstallPlatform } from "@/lib/installPrompt";
import { useCallback, useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { subscribeToPush, unsubscribeFromPush } from "@/lib/pushSubscription";
import type { NotificationPrefs } from "@/types";

/**
 * The evening nudge: one push at night if nothing was logged that day.
 *
 * Turning it on has to ask this browser for permission and register the
 * device with the server — flipping the setting alone stored "on" and
 * delivered nothing. Off unregisters the device. The time zone is what
 * lets the server tell when "evening" is.
 *
 * Shared by You (the switch) and Home (the one-time offer after the third
 * log), so both do exactly the same thing.
 */
export function useEveningNudge() {
  const { settings, updateSettings } = useSettings();
  const on = settings.notificationPrefs?.enabled ?? false;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const set = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      setMessage(null);
      setBusy(true);
      try {
        if (enabled) {
          if (!("Notification" in window) || !("serviceWorker" in navigator)) {
            setMessage(
              detectInstallPlatform(navigator.userAgent, navigator.maxTouchPoints) === "ios"
                ? "On iPhone and iPad, add ExpenStream to your Home Screen first and open it from there. Then turn this on."
                : "This browser cannot show notifications.",
            );
            return false;
          }
          if (Notification.permission === "denied") {
            setMessage("Notifications are blocked for this site. Allow them in the browser's site settings, then try again.");
            return false;
          }
          if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return false;
          if (!(await subscribeToPush())) {
            setMessage("Could not turn notifications on for this device.");
            return false;
          }
        } else {
          await unsubscribeFromPush();
        }
        const base: NotificationPrefs = {
          enabled: false,
          eveningReminder: true,
          eveningReminderTime: "21:00",
          weeklyDigest: false,
          budgetAlerts: true,
          ...settings.notificationPrefs,
        };
        await updateSettings({
          notificationPrefs: {
            ...base,
            enabled,
            ...(enabled ? { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } : {}),
          },
        });
        return true;
      } finally {
        setBusy(false);
      }
    },
    [settings.notificationPrefs, updateSettings],
  );

  return { on, busy, message, set, toggle: () => set(!on) };
}
