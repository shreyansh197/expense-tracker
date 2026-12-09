"use client";

import { useParams } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { LedgerScreen } from "@/components/work/LedgerScreen";

export default function LedgerPage() {
  const { ledgerId } = useParams<{ ledgerId: string }>();
  return (
    <AppShell>
      <LedgerScreen id={ledgerId} />
    </AppShell>
  );
}
