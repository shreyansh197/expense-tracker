"use client";

import { AppShell } from "@/components/layout/AppShell";
import { WishlistScreen } from "@/components/wishlist/WishlistScreen";
import { usePageTitle } from "@/hooks/usePageTitle";

export default function WishlistPage() {
  usePageTitle("Wishlist");
  return (
    <AppShell>
      <WishlistScreen />
    </AppShell>
  );
}
