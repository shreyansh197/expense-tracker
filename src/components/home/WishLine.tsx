"use client";

import Link from "next/link";
import { useWishSavings } from "@/hooks/useWishSavings";
import { useSettings } from "@/hooks/useSettings";
import { whenWords } from "@/lib/wishSavings";
import { judgeWish } from "@/lib/wishlist";
import { useMonthContext } from "@/hooks/useMonthContext";

/**
 * One quiet line under Today's number while something is on the wishlist:
 * the thing at the top, how much of it is saved, and when it should be
 * ready — so the goal is in sight on the screen opened every day, without
 * a card or a nudge. It opens the list.
 */
export function WishLine(props: { formatCurrency: (n: number) => string; room: number }) {
  const { settings } = useSettings();
  // Nothing wanted: don't read the whole ledger for a line that won't show.
  if (!(settings.wishlist ?? []).some((i) => !i.boughtAt)) return null;
  return <WishLineFor {...props} />;
}

function WishLineFor({ formatCurrency, room }: { formatCurrency: (n: number) => string; room: number }) {
  const s = useWishSavings();
  const { ctx } = useMonthContext();
  const top = s?.progress[0];
  if (!s || !top) return null;
  const money = (n: number) => formatCurrency(Math.round(n));
  const pct = Math.min(100, Math.round((top.saved / Math.max(top.item.amount, 0.01)) * 100));
  // The same words the wishlist uses for it.
  const when = top.ready
    ? "ready"
    : ctx && judgeWish({ ...top.item, amount: top.rest }, ctx).fold === "go"
      ? "fits today"
      : top.readyIn
        ? `ready in ${whenWords(top.readyIn)}`
        : null;
  return (
    <Link
      href="/wishlist"
      className="es-press es-mono"
      aria-label={`Wishlist: ${top.item.name}, ${money(top.saved)} of ${money(top.item.amount)} saved${when ? `, ${when}` : ""}`}
      style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, fontSize: 11, letterSpacing: "1px", color: "var(--ink-3)", textDecoration: "none" }}
    >
      <span aria-hidden="true" style={{ width: 34, height: 4, borderRadius: 2, overflow: "hidden", background: "color-mix(in srgb, var(--ink) 12%, transparent)", flex: "none" }}>
        <span style={{ display: "block", height: "100%", width: `${pct}%`, background: "var(--ink-2)" }} />
      </span>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {top.item.name.toUpperCase()} · {pct}% SAVED
        {when ? ` · ${when.toUpperCase()}` : ""}
        {room > 0 ? ` · ${money(room)} KEPT ASIDE` : ""}
      </span>
    </Link>
  );
}
