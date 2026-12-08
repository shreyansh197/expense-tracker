"use client";

import { AppShell } from "@/components/layout/AppShell";
import { CurrencyScreen } from "@/components/you/CurrencyScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function CurrencyPage() {
  usePageTitle("Currency");
  return (
    <AppShell>
      <CurrencyScreen />
    </AppShell>
  );
}
