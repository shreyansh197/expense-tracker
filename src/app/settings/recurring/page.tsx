"use client";

import { AppShell } from "@/components/layout/AppShell";
import { RecurringScreen } from "@/components/you/RecurringScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function RecurringPage() {
  usePageTitle("Recurring");
  return (
    <AppShell>
      <RecurringScreen />
    </AppShell>
  );
}
