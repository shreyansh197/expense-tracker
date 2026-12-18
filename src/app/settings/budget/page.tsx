"use client";

import { AppShell } from "@/components/layout/AppShell";
import { BudgetScreen } from "@/components/you/BudgetScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function BudgetPage() {
  usePageTitle("What comes in");
  return (
    <AppShell>
      <BudgetScreen />
    </AppShell>
  );
}
