"use client";

import { Suspense } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { MonthScreen } from "@/components/month/MonthScreen";

/**
 * Month — what the Analytics page became.
 *
 * Two readings of the same month: Overview, which is its shape, and All
 * entries, which is every line of it. The merchant list, category seasons,
 * rolling average and category velocity are gone: the first needs merchant
 * parsing the app does not do, the middle two were unreadable at this width,
 * and the last had no data to show.
 *
 * The route keeps its path so existing links and the dock still work.
 */
export default function MonthPage() {
  return (
    <Suspense>
      <AppShell hideBottomNav>
        <MonthScreen />
      </AppShell>
    </Suspense>
  );
}
