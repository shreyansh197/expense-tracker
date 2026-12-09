"use client";

import { AppShell } from "@/components/layout/AppShell";
import { LockScreen } from "@/components/you/LockScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function LockPage() {
  usePageTitle("PIN lock");
  return (
    <AppShell>
      <LockScreen />
    </AppShell>
  );
}
