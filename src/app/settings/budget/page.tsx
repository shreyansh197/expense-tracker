"use client";

import { AppShell } from "@/components/layout/AppShell";
import { BudgetScreen } from "@/components/you/BudgetScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function BudgetPage() {
  usePageTitle("The budget");
  return (
    <AppShell hideBottomNav>
      <BudgetScreen />
    </AppShell>
  );
}
