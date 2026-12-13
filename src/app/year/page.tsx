"use client";

import { Suspense } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { YearScreen } from "@/components/year/YearScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function YearPage() {
  usePageTitle("Your year");
  return (
    <Suspense>
      <AppShell>
        <YearScreen />
      </AppShell>
    </Suspense>
  );
}
