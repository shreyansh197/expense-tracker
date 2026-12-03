"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, useRef, useId } from "react";
import { m, AnimatePresence } from "framer-motion";
import { List, Plus, MoreHorizontal } from "lucide-react";
import { IconDashboard, IconAnalytics, IconSettings, IconBusiness } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import { useUIStore } from "@/stores/uiStore";
import { useSettings } from "@/hooks/useSettings";
import { spring, duration, ease, distance } from "@/lib/motion/tokens";
import { QuickAddSheet } from "@/components/layout/QuickAddSheet";

const springStiff = spring.stiff;

/* ── DESTINATIONS (no Add — the docked add button handles that) ──── */

const HOME = { href: "/", icon: IconDashboard, label: "Home" };
const EXPENSES = { href: "/expenses", icon: List, label: "Expenses" };
const ANALYTICS = { href: "/analytics", icon: IconAnalytics, label: "Analytics" };
const SETTINGS = { href: "/settings", icon: IconSettings, label: "Settings" };
const BUSINESS = { href: "/business", icon: IconBusiness, label: "Business" };

type NavItem = typeof HOME | typeof EXPENSES | typeof ANALYTICS | typeof SETTINGS | typeof BUSINESS;

/**
 * The bar is always five slots: two destinations, the add button, two more.
 * Personal mode fills them with its four destinations. Business mode has five
 * destinations, so Business takes a slot and the two least-visited (Analytics,
 * Settings) move under More — the add button never leaves the centre and Home
 * and Expenses never move.
 */
const personalLinks: NavItem[] = [HOME, EXPENSES, ANALYTICS, SETTINGS];
const businessLinks: NavItem[] = [HOME, EXPENSES, BUSINESS];
const businessOverflow: NavItem[] = [ANALYTICS, SETTINGS];

/* ── NAV BAR HEIGHT (px) — mirrored by --nav-height in globals.css ── */
const NAV_HEIGHT = 64;
/** Destinations rendered before the add button. */
const LEADING_SLOTS = 2;

const TAB_CLASS = "flex min-h-[48px] w-full flex-col items-center justify-center gap-1 rounded-ui-lg transition-colors";

/* ── COMPONENT ────────────────────────────────────────────── */

export function BottomNav() {
  const pathname = usePathname();
  const openAddForm = useUIStore((s) => s.openAddForm);
  const openLedgerForm = useUIStore((s) => s.openLedgerForm);
  const { settings } = useSettings();
  const isBusiness = settings.businessMode;
  const isBusinessRoute = pathname.startsWith("/business");
  const isLedgerDetail = /^\/business\/[^/]+/.test(pathname);
  // The add button is docked in the bar, so it never covers content. It is only
  // withheld on a ledger detail, where "add" means a payment, not an expense.
  const shouldHideFAB = isLedgerDetail;

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);
  const moreButtonRef = useRef<HTMLButtonElement>(null);
  const moreMenuId = useId();

  const navLinks = isBusiness ? businessLinks : personalLinks;
  const overflow = isBusiness ? businessOverflow : [];
  const isBizAction = isBusiness && isBusinessRoute;

  const isActiveHref = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  const overflowActive = overflow.some((item) => isActiveHref(item.href));

  const closeMore = (restoreFocus = false) => {
    setMoreOpen(false);
    if (restoreFocus) moreButtonRef.current?.focus();
  };

  const handleFabPointerDown = () => {
    didLongPress.current = false;
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate([10, 30, 10]);
      setQuickAddOpen(true);
    }, 450);
  };

  const cancelLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  const handleFabClick = () => {
    if (didLongPress.current) return; // sheet already opened
    cancelLongPress();
    setMoreOpen(false);
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(30);
    if (isBizAction) {
      openLedgerForm();
    } else {
      openAddForm();
    }
  };

  /** Icon on its pill + label — shared by destination tabs and the More tab. */
  const tabFace = (Icon: NavItem["icon"] | typeof MoreHorizontal, label: string, active: boolean, biz: boolean) => (
    <>
      <span className="relative flex h-7 w-12 items-center justify-center">
        {active && (
          <m.span
            layoutId="nav-pill"
            className="absolute inset-0 rounded-ui-full"
            style={{
              background: biz
                ? "var(--biz-accent-soft)"
                : "color-mix(in srgb, var(--accent) 16%, transparent)",
            }}
            transition={springStiff}
          />
        )}
        <Icon size={20} strokeWidth={active ? 2.1 : 1.7} className="relative" aria-hidden="true" />
      </span>
      <span className={cn("text-[11px] leading-none", active ? "font-semibold" : "font-medium")}>
        {label}
      </span>
    </>
  );

  const renderTab = (item: NavItem) => {
    const active = isActiveHref(item.href);
    const biz = item.href === "/business";
    return (
      <Link
        key={item.href}
        href={item.href}
        {...(item.label === "Settings" ? { "data-tour": "nav-settings" } : {})}
        aria-current={active ? "page" : undefined}
        onClick={() => setMoreOpen(false)}
        className={TAB_CLASS}
        style={{ color: active ? (biz ? "var(--biz-accent-text)" : "var(--accent)") : "var(--text-tertiary)" }}
      >
        {tabFace(item.icon, item.label, active, biz)}
      </Link>
    );
  };

  const fab = (
    <div key="add" className="flex items-center justify-center">
      {!shouldHideFAB && (
        <m.button
          data-tour="fab"
          onClick={handleFabClick}
          onPointerDown={handleFabPointerDown}
          onPointerUp={cancelLongPress}
          onPointerLeave={cancelLongPress}
          onPointerCancel={cancelLongPress}
          aria-label={isBizAction ? "Add ledger" : "Add expense"}
          title={isBizAction ? "Add ledger (Ctrl+N)" : "Add expense (Ctrl+N) · Hold for quick add"}
          className="flex h-12 w-12 items-center justify-center rounded-ui-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-accent focus-visible:ring-offset-[var(--surface)]"
          style={{
            background: isBizAction ? "var(--biz-accent)" : "var(--accent)",
            color: "var(--on-accent)",
            boxShadow: "var(--shadow-sm)",
          }}
          initial={false}
          whileTap={{ scale: 0.94, transition: { duration: duration.instant, ease: ease.press } }}
          transition={{ duration: duration.normal, ease: ease.settle }}
        >
          <Plus size={24} strokeWidth={2.25} aria-hidden="true" />
        </m.button>
      )}
    </div>
  );

  /** More: a disclosure (button + list of links), not an ARIA menu — Tab moves through it. */
  const moreTab = overflow.length > 0 && (
    <button
      key="more"
      ref={moreButtonRef}
      type="button"
      onClick={() => setMoreOpen((v) => !v)}
      aria-expanded={moreOpen}
      aria-controls={moreOpen ? moreMenuId : undefined}
      className={TAB_CLASS}
      style={{ color: overflowActive || moreOpen ? "var(--accent)" : "var(--text-tertiary)" }}
    >
      {tabFace(MoreHorizontal, "More", overflowActive, false)}
    </button>
  );

  return (
    <>
      <QuickAddSheet open={quickAddOpen} onClose={() => setQuickAddOpen(false)} />

      <nav
        aria-label="Main navigation"
        className="fixed bottom-0 left-0 right-0 z-[100] border-t lg:hidden"
        style={{
          paddingBottom: "env(safe-area-inset-bottom)",
          background: "var(--surface)",
          borderColor: "var(--border-subtle)",
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape" && moreOpen) {
            e.stopPropagation();
            closeMore(true);
          }
        }}
      >
        <div
          className="relative mx-auto grid w-full max-w-lg grid-cols-5 items-stretch px-1"
          style={{ height: NAV_HEIGHT }}
        >
          {navLinks.slice(0, LEADING_SLOTS).map(renderTab)}
          {fab}
          {navLinks.slice(LEADING_SLOTS).map(renderTab)}
          {moreTab}

          <AnimatePresence>
            {moreOpen && overflow.length > 0 && (
              <>
                {/* Tap-away layer: behind the bar's own controls, above the page */}
                <div
                  key="more-scrim"
                  className="fixed inset-0 -z-[1]"
                  aria-hidden="true"
                  onClick={() => closeMore()}
                />
                <m.ul
                  key="more-list"
                  id={moreMenuId}
                  aria-label="More destinations"
                  className="absolute bottom-full right-2 mb-2 w-56 rounded-2xl border p-1.5"
                  style={{
                    background: "var(--surface-popover)",
                    borderColor: "var(--border)",
                    boxShadow: "var(--shadow-lg)",
                  }}
                  initial={{ opacity: 0, y: distance.sm }}
                  animate={{ opacity: 1, y: 0, transition: { duration: duration.fast, ease: ease.out } }}
                  exit={{ opacity: 0, transition: { duration: duration.exit, ease: ease.in } }}
                >
                  {overflow.map((item) => {
                    const active = isActiveHref(item.href);
                    const Icon = item.icon;
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          {...(item.label === "Settings" ? { "data-tour": "nav-settings" } : {})}
                          aria-current={active ? "page" : undefined}
                          onClick={() => closeMore()}
                          className="flex min-h-12 items-center gap-3 rounded-ui-lg px-3 text-[0.9375rem] font-medium transition-colors hover:bg-[var(--surface-secondary)]"
                          style={{
                            color: active ? "var(--accent)" : "var(--text-primary)",
                            background: active ? "color-mix(in srgb, var(--accent) 12%, transparent)" : undefined,
                          }}
                        >
                          <Icon size={20} strokeWidth={active ? 2.1 : 1.7} aria-hidden="true" />
                          {item.label}
                        </Link>
                      </li>
                    );
                  })}
                </m.ul>
              </>
            )}
          </AnimatePresence>
        </div>
      </nav>
    </>
  );
}
