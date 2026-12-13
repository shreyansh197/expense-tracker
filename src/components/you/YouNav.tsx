"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { usePinLock } from "@/hooks/usePinLock";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import { Stamp } from "@/components/paper/Stamp";
import { useYouLedger } from "./useYouLedger";
import { useEveningNudge } from "./useEveningNudge";

type Row =
  | { kind: "link"; href: string; label: string; value?: string }
  | { kind: "act"; label: string; value: string; onPress: () => void; disabled?: boolean };

const THEMES = ["light", "dark", "system"] as const;
const THEME_LABEL: Record<string, string> = { light: "Light", dark: "Dark", system: "Auto" };

/**
 * The You list, kept on the left while a setting is open on the right —
 * the iPad's split view. Everything the You page lists is here, so you can
 * step from one setting to the next without going back: the pages open on
 * the right (the open one filled in ink), and the switches that live on
 * the You page itself — Work, Paper, the evening nudge — flip in place.
 */
export function YouNav() {
  const pathname = usePathname().split("#")[0];
  const router = useRouter();
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { isEnabled: pinOn } = usePinLock();
  const { theme, setTheme } = useTheme();
  const { user, logout } = useAuth();
  const you = useYouLedger();
  const nudge = useEveningNudge();
  const [busy, setBusy] = useState(false);
  const work = settings.businessMode ?? false;
  const wishCount = settings.wishlist?.length ?? 0;

  const groups: { label: string; rows: Row[] }[] = [
    {
      label: "Money",
      rows: [
        { kind: "link", href: "/settings/budget", label: "Monthly budget", value: formatCurrency(you.budget) },
        { kind: "link", href: "/settings/categories", label: "Categories", value: `${you.categoryCount} · ${you.cappedCount} capped` },
        { kind: "link", href: "/settings/recurring", label: "Recurring", value: `${formatCurrency(you.recurringTotal)} a month` },
        { kind: "link", href: "/wishlist", label: "Wishlist", value: wishCount ? `${wishCount}` : "Empty" },
        { kind: "link", href: "/year", label: "Your year", value: String(new Date().getFullYear()) },
        { kind: "link", href: "/settings/currency", label: "Currency", value: settings.currency },
      ],
    },
    {
      label: "Work",
      rows: [{ kind: "act", label: "Work ledger", value: work ? "On" : "Off", onPress: () => void updateSettings({ businessMode: !work }) }],
    },
    {
      label: "The app",
      rows: [
        {
          kind: "act",
          label: "Paper",
          value: THEME_LABEL[theme] ?? "Auto",
          onPress: () => setTheme(THEMES[(THEMES.indexOf(theme as (typeof THEMES)[number]) + 1) % THEMES.length]),
        },
        { kind: "link", href: "/settings/lock", label: "Lock with a PIN", value: pinOn ? "On" : "Off" },
        { kind: "link", href: "/settings/notifications", label: "Notifications" },
        { kind: "act", label: "Evening nudge", value: nudge.on ? "On" : "Off", onPress: () => void nudge.toggle(), disabled: nudge.busy },
      ],
    },
    { label: "Your data", rows: [{ kind: "link", href: "/settings/data", label: "Take a copy, bring entries in" }] },
    {
      label: "Account",
      rows: [
        { kind: "link", href: "/settings/account", label: user?.name ?? "Your account" },
        { kind: "link", href: "/settings/security", label: "Sign in & security" },
      ],
    },
  ];

  return (
    <nav aria-label="You" className="es-you-nav">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "0 6px" }}>
        <Link href="/settings" className="es-press" style={{ color: "inherit", textDecoration: "none" }}>
          <span className="es-display" style={{ fontSize: 30, letterSpacing: "-0.6px" }}>
            ‹ You
          </span>
        </Link>
        {you.monthsKept >= 2 && you.since && (
          <Stamp lead="Keeping it" tilt={-5} size={11}>
            SINCE {you.since.slice(-4)}
          </Stamp>
        )}
      </div>
      {you.monthsKept > 0 && (
        <p style={{ margin: "-6px 6px 0", fontSize: 12.5, color: "var(--ink-3)" }}>
          {you.monthsUnder} of {you.monthsKept} months under budget · {you.entries.toLocaleString()} entries
        </p>
      )}
      {groups.map((g) => (
        <div key={g.label} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <span className="es-grp" style={{ padding: "0 12px 2px", fontSize: 11 }}>
            {g.label}
          </span>
          <div style={{ background: "var(--card)", borderRadius: 14, padding: 3 }}>
            {g.rows.map((r) => {
              if (r.kind === "act") {
                return (
                  <button key={r.label} type="button" className="es-btn es-press es-you-nav-row" onClick={r.onPress} disabled={r.disabled} aria-label={`${r.label}: ${r.value}. Change`}>
                    <span style={{ flex: 1, textAlign: "left" }}>{r.label}</span>
                    <span style={{ fontSize: 12.5, opacity: 0.8 }}>{r.value}</span>
                    <span aria-hidden="true" style={{ fontSize: 13, opacity: 0.75 }}>
                      ›
                    </span>
                  </button>
                );
              }
              const on = pathname === r.href;
              return (
                <Link key={r.href} href={r.href} aria-current={on ? "page" : undefined} className="es-press es-you-nav-row" data-on={on ? "yes" : "no"}>
                  <span style={{ flex: 1, minWidth: 0, fontWeight: on ? 650 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.label}</span>
                  {r.value && <span style={{ fontSize: 12.5, opacity: 0.8, flex: "none" }}>{r.value}</span>}
                  <span aria-hidden="true" style={{ fontSize: 13, opacity: 0.75 }}>
                    ›
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
      <div style={{ flex: 1 }} />
      <button
        type="button"
        className="es-btn es-press"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await logout();
            router.push("/");
          } finally {
            setBusy(false);
          }
        }}
        style={{ flex: "none", height: 42, borderRadius: 13, border: "1.5px solid var(--edge)", fontSize: 14, fontWeight: 600, display: "grid", placeItems: "center" }}
      >
        {busy ? "Signing out…" : "Sign out"}
      </button>
    </nav>
  );
}
