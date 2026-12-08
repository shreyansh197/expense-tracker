"use client";

import { AppShell } from "@/components/layout/AppShell";
import { YouScreen } from "@/components/you/YouScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function SettingsPage() {
  usePageTitle("Settings");
  return (
    <AppShell hideBottomNav>
      <YouScreen />
    </AppShell>
  );
}
