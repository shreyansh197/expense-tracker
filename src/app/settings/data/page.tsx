"use client";

import { AppShell } from "@/components/layout/AppShell";
import { DataScreen } from "@/components/you/DataScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function DataPage() {
  usePageTitle("Your data");
  return (
    <AppShell>
      <DataScreen />
    </AppShell>
  );
}
