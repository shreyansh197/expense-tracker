"use client";

import { AppShell } from "@/components/layout/AppShell";
import { SecurityScreen } from "@/components/you/SecurityScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function SecurityPage() {
  usePageTitle("Sign in & security");
  return (
    <AppShell>
      <SecurityScreen />
    </AppShell>
  );
}
