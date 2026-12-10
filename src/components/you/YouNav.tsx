"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { usePinLock } from "@/hooks/usePinLock";

const GROUPS: { label: string; rows: { href: string; label: string }[] }[] = [
  {
    label: "Money",
    rows: [
      { href: "/settings/budget", label: "Monthly budget" },
      { href: "/settings/categories", label: "Categories" },
      { href: "/settings/recurring", label: "Recurring" },
      { href: "/settings/currency", label: "Currency" },
    ],
  },
  { label: "The app", rows: [{ href: "/settings/lock", label: "Lock with a PIN" }] },
  { label: "Your data", rows: [{ href: "/settings/data", label: "Copy, import, delete" }] },
  {
    label: "Account",
    rows: [
      { href: "/settings/account", label: "Your account" },
      { href: "/settings/security", label: "Sign in & security" },
    ],
  },
];

/**
 * The You list, kept on the left while a setting is open on the right —
 * the iPad's split view. The open one is filled in ink, so you can see
 * where you are and step to the next setting without going back first.
 */
export function YouNav() {
  const pathname = usePathname().split("#")[0];
  const { settings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { isEnabled: pinOn } = usePinLock();
  const value: Record<string, string> = {
    "/settings/budget": settings.salary > 0 ? formatCurrency(settings.salary) : "",
    "/settings/currency": settings.currency,
    "/settings/lock": pinOn ? "On" : "Off",
  };

  return (
    <nav aria-label="You" className="es-you-nav">
      <Link href="/settings" className="es-press" style={{ color: "inherit", textDecoration: "none", padding: "0 6px" }}>
        <span className="es-display" style={{ fontSize: 30, letterSpacing: "-0.6px" }}>
          ‹ You
        </span>
      </Link>
      {GROUPS.map((g) => (
        <div key={g.label} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span className="es-grp" style={{ padding: "0 12px 2px", fontSize: 10.5 }}>
            {g.label}
          </span>
          <div style={{ background: "var(--card)", borderRadius: 14, padding: 3 }}>
            {g.rows.map((r) => {
              const on = pathname === r.href;
              return (
                <Link
                  key={r.href}
                  href={r.href}
                  aria-current={on ? "page" : undefined}
                  className="es-press es-you-nav-row"
                  data-on={on ? "yes" : "no"}
                >
                  <span style={{ flex: 1, fontWeight: on ? 650 : 500 }}>{r.label}</span>
                  {value[r.href] && <span style={{ fontSize: 12.5, opacity: 0.8 }}>{value[r.href]}</span>}
                  <span aria-hidden="true" style={{ fontSize: 13, opacity: 0.55 }}>
                    ›
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
