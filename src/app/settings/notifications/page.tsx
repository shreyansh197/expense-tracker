"use client";

import { AppShell } from "@/components/layout/AppShell";
import { NotificationsScreen } from "@/components/you/NotificationsScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function NotificationsPage() {
  usePageTitle("Notifications");
  return (
    <AppShell>
      <NotificationsScreen />
    </AppShell>
  );
}
