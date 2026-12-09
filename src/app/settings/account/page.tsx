"use client";

import { AppShell } from "@/components/layout/AppShell";
import { AccountScreen } from "@/components/you/AccountScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function AccountPage() {
  usePageTitle("Account");
  return (
    <AppShell>
      <AccountScreen />
    </AppShell>
  );
}
