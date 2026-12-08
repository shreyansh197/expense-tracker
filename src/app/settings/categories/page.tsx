"use client";

import { AppShell } from "@/components/layout/AppShell";
import { CategoriesScreen } from "@/components/you/CategoriesScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function CategoriesPage() {
  usePageTitle("Categories");
  return (
    <AppShell hideBottomNav>
      <CategoriesScreen />
    </AppShell>
  );
}
