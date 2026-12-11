"use client";

import { useSettings } from "@/hooks/useSettings";
import type { NotificationPrefs } from "@/types";
import { SubScreen } from "./SubScreen";
import { ControlRow, Group, Note, Switch } from "./parts";
import { useEveningNudge } from "./useEveningNudge";

type Kind = "eveningReminder" | "weeklyDigest" | "budgetAlerts" | "smartNudges" | "billReminders";

/** Each kind of notification, said the way it will read when it arrives. */
const KINDS: { key: Kind; label: string; sub: string; fallback: boolean }[] = [
  { key: "eveningReminder", label: "Evening summary", sub: "9 pm: today's total, or a note if nothing was logged", fallback: true },
  { key: "weeklyDigest", label: "Your week", sub: "Sunday evening, in place of the summary", fallback: false },
  { key: "budgetAlerts", label: "Budget alerts", sub: "At three-quarters spent, and if the month goes over", fallback: true },
  { key: "smartNudges", label: "Morning figure", sub: "9 am: what a day can hold and stay inside budget", fallback: false },
  { key: "billReminders", label: "Bills due tomorrow", sub: "9 am, the day before a recurring payment", fallback: true },
];

/**
 * Which notifications arrive, one switch each, and whether they may show
 * amounts. Apple asks that people can turn off the kinds they do not want
 * without losing the ones they do, and that private details stay off a
 * Lock Screen unless the person chose otherwise.
 */
export function NotificationsScreen() {
  const { settings, updateSettings } = useSettings();
  const nudge = useEveningNudge();
  const prefs = settings.notificationPrefs;

  const set = (patch: Partial<NotificationPrefs>) => {
    const base: NotificationPrefs = {
      enabled: false,
      eveningReminder: true,
      eveningReminderTime: "21:00",
      weeklyDigest: false,
      budgetAlerts: true,
      ...prefs,
    };
    void updateSettings({ notificationPrefs: { ...base, ...patch } });
  };

  return (
    <SubScreen title="Notifications">
      <Group label="On this device">
        <ControlRow label="Notifications" sub={nudge.on ? "On" : "Off — nothing is sent"}>
          <Switch on={nudge.on} label="Notifications" onToggle={() => void nudge.toggle()} disabled={nudge.busy} />
        </ControlRow>
        {nudge.message && (
          <p role="alert" style={{ fontSize: 12, color: "var(--over)", margin: "0 0 10px" }}>
            {nudge.message}
          </p>
        )}
      </Group>

      <Group label="Which ones">
        {KINDS.map((k) => {
          const on = prefs?.[k.key] ?? k.fallback;
          return (
            <ControlRow key={k.key} label={k.label} sub={k.sub}>
              <Switch on={nudge.on && on} label={k.label} onToggle={() => set({ [k.key]: !on })} disabled={!nudge.on} />
            </ControlRow>
          );
        })}
        {!nudge.on && <Note>Turn notifications on to choose.</Note>}
      </Group>

      <Group label="Privacy">
        <ControlRow label="Hide amounts" sub="Notifications say what kind of news there is, without the figures">
          <Switch
            on={!!prefs?.hideAmounts}
            label="Hide amounts"
            onToggle={() => set({ hideAmounts: !prefs?.hideAmounts })}
            disabled={!nudge.on}
          />
        </ControlRow>
        <Note>Useful if other people can see your Lock Screen.</Note>
      </Group>
    </SubScreen>
  );
}
