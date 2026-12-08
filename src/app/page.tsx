"use client";

import { Suspense } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { HomeScreen } from "@/components/home/HomeScreen";

/**
 * Home.
 *
 * The screen answers one question — what can I spend today — and makes
 * logging an expense the easiest thing on it. Everything that used to live
 * here (forecasts, budget-vs-actuals, narrative insights, category charts)
 * is still in the app under Month; it just isn't what you are greeted with.
 *
 * `hideBottomNav` keeps AppShell's own mobile nav out of the way, because
 * the Home dock replaces it.
 */
export default function HomePage() {
  return (
    <Suspense>
      <AppShell hideBottomNav>
        <HomeScreen />
      </AppShell>
    </Suspense>
  );
}
