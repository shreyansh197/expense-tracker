"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { Sidebar } from "@/components/layout/Sidebar";
import { BottomNav } from "@/components/layout/BottomNav";
import { ExpenseFormModal } from "@/components/expenses/ExpenseFormModal";
import { AuthModal } from "@/components/onboarding/AuthModal";
import { WelcomeTutorial } from "@/components/onboarding/WelcomeTutorial";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { KeyboardShortcutsHelp } from "@/components/ui/KeyboardShortcutsHelp";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { useSettings } from "@/hooks/useSettings";
import { useAuth } from "@/components/providers/AuthProvider";
import { useUIStore } from "@/stores/uiStore";
import { CalculationsProvider } from "@/contexts/CalculationsContext";
import { RouteTransition } from "@/components/motion/RouteTransition";
import { onWorkspaceAccessDenied } from "@/lib/syncEngine";
import { useToast } from "@/components/ui/Toast";
import { PinLock } from "@/components/app/PinLock";
import { usePinLock } from "@/hooks/usePinLock";
import { ownsSideways } from "@/components/layout/monthSwipe";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { PullToRefreshIndicator } from "@/components/ui/PullToRefreshIndicator";
import { pullChanges } from "@/lib/syncEngine";
import { OfflineBanner } from "@/components/sync/SyncIndicator";
import { SyncDeadLetterBanner } from "@/components/sync/SyncDeadLetterBanner";
import { useBudgetHealthBg } from "@/hooks/useBudgetHealthBg";
import { useSunsetTheme } from "@/hooks/useSunsetTheme";
import { WatcherConstellation } from "@/components/ui/WatcherConstellation";
import { useWatcher } from "@/hooks/useWatcher";

interface AppShellProps {
  children: React.ReactNode;
  /** Set by a route that brings its own bottom navigation (the Home screen's
   *  dock), so the two don't stack on top of each other on mobile. */
  hideBottomNav?: boolean;
}

function AppShellInner({ children, hideBottomNav }: AppShellProps) {
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  useKeyboardShortcuts(() => setShowShortcuts(true));
  const { nextMonth, prevMonth } = useUIStore();
  const { toast } = useToast();

  // Ambient background health drift
  useBudgetHealthBg();

  // Sunset auto-theme (switch dark/light based on time of day)
  useSunsetTheme();

  // Watcher ambient AI
  const { insight, dismiss } = useWatcher();

  // Pull-to-refresh: sync data from server + reload local state
  const handleRefresh = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(30);
    // Pull latest from server (sync engine)
    await pullChanges().catch(() => {});
    // Notify any listening components to re-read local DB
    window.dispatchEvent(new CustomEvent("pull-to-refresh"));
  }, []);
  const formOpen = useUIStore((s) => s.showExpenseForm);
  const { pulling, pullDistance, refreshing, ready } = usePullToRefresh({ onRefresh: handleRefresh, enabled: !formOpen });

  // Listen for 403 workspace access denied from sync engine
  useEffect(() => {
    return onWorkspaceAccessDenied(() => {
      setAccessDenied(true);
      toast("You no longer have access to this workspace. Contact the workspace owner.");
    });
  }, [toast]);

  // Swipe to navigate months (mobile)
  //
  // Only when nothing nearer the finger wants the gesture. The page is
  // full of things that read a sideways drag themselves — strips of
  // chips you scroll, a month bar you scrub, rows you swipe to delete —
  // and this used to take every one of them and change the month under
  // the person instead. It cannot be left to the child to stop: this
  // listens for touch events and they handle pointer ones, which are
  // separate streams, so stopping propagation on one says nothing to
  // the other.
  const touchStart = useRef<{ x: number; y: number; mine: boolean; axis: boolean } | null>(null);
  const onTouchStart = useCallback((e: React.TouchEvent) => {
    // A second finger means a pinch or a scroll, not a month swipe.
    if (e.touches.length !== 1) {
      touchStart.current = null;
      return;
    }
    const t = e.touches[0];
    touchStart.current = {
      x: t.clientX,
      y: t.clientY,
      mine: !ownsSideways(e.target, e.currentTarget),
      axis: false,
    };
  }, []);
  const onTouchMove = useCallback((e: React.TouchEvent) => {
    const s = touchStart.current;
    if (!s) return;
    if (e.touches.length !== 1) {
      touchStart.current = null;
      return;
    }
    // Settle the axis the first time the finger has gone anywhere, and
    // let the gesture go if it turns out to be a scroll. Comparing only
    // where the finger started and where it left meant a long vertical
    // scroll that wandered sideways on the way counted as a swipe.
    if (!s.axis) {
      const dx = e.touches[0].clientX - s.x;
      const dy = e.touches[0].clientY - s.y;
      if (Math.abs(dx) > 12 || Math.abs(dy) > 12) {
        s.axis = true;
        if (Math.abs(dy) >= Math.abs(dx)) s.mine = false;
      }
    }
  }, []);
  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    const s = touchStart.current;
    if (!s) return;
    const dx = e.changedTouches[0].clientX - s.x;
    const dy = e.changedTouches[0].clientY - s.y;
    const mine = s.mine;
    touchStart.current = null;
    if (!mine) return;
    // Only trigger if horizontal swipe is dominant and >80px
    if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (typeof navigator !== "undefined" && navigator.vibrate) navigator.vibrate(30);
      const change = dx > 0 ? prevMonth : nextMonth;
      if (typeof document !== "undefined" && "startViewTransition" in document) {
        (document as unknown as { startViewTransition: (cb: () => void) => void }).startViewTransition(change);
      } else {
        change();
      }
    }
  }, [nextMonth, prevMonth]);

  return (
    <>
      <PullToRefreshIndicator pulling={pulling} pullDistance={pullDistance} refreshing={refreshing} ready={ready} />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[999] focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-on-accent focus:shadow-lg"
      >
        Skip to main content
      </a>
      <ErrorBoundary>
        <CalculationsProvider>
          <OfflineBanner />
          <SyncDeadLetterBanner />
          {accessDenied && (
            <div className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium" style={{ background: 'var(--danger-soft)', color: 'var(--danger-text)' }} role="alert">
              <span className="flex-1">You no longer have access to this workspace. Sync has been paused.</span>
              <button
                onClick={() => setAccessDenied(false)}
                className="rounded-lg px-3 py-2.5 text-xs font-semibold transition-colors hover:bg-err-soft"
              >
                Dismiss
              </button>
            </div>
          )}
          <div className="flex flex-1 overflow-hidden">
            <Sidebar />
            <main
              id="main-content"
              className={`app-shell-content flex-1 overflow-y-auto lg:pb-0 ${hideBottomNav ? "" : "pb-[calc(var(--nav-height)+env(safe-area-inset-bottom)+1.5rem)]"}`}
              onTouchStart={onTouchStart}
              onTouchMove={onTouchMove}
              onTouchEnd={onTouchEnd}
              onTouchCancel={() => (touchStart.current = null)}
            >
              <RouteTransition>
                {children}
              </RouteTransition>
            </main>
          </div>
          {!hideBottomNav && <BottomNav />}
          <WatcherConstellation insight={insight} onDismiss={dismiss} />
        </CalculationsProvider>
      </ErrorBoundary>
      <ExpenseFormModal />
      <KeyboardShortcutsHelp
        open={showShortcuts}
        onClose={() => setShowShortcuts(false)}
      />
    </>
  );
}



export function AppShell({ children, hideBottomNav }: AppShellProps) {
  const { updateSettings, markOnboarded } = useSettings();
  const { isAuthenticated } = useAuth();
  const [hydrated, setHydrated] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const pinLock = usePinLock();

  useEffect(() => {
    setHydrated(true);
    // One-time migration: copy old spendly-* and expense-tracker-* localStorage keys to expenstream-*
    if (!localStorage.getItem("expenstream-migrated")) {
      const keyMap: Record<string, string> = {
        "spendly-kpi-expanded": "expenstream-kpi-expanded",
        "spendly-last-category": "expenstream-last-category",
        "spendly-expenses-sort": "expenstream-expenses-sort",
        "spendly-tutorial-seen": "expenstream-tutorial-seen",
        "expense-tracker-auth": "expenstream-auth",
        "expense-tracker-sync-cursor": "expenstream-sync-cursor",
        "expense-tracker-offline-mutations": "expenstream-offline-mutations",
        "expense-tracker-offline-queue": "expenstream-offline-queue",
        "expense-tracker-recurring-applied": "expenstream-recurring-applied",
        "expense-tracker-app-mode": "expenstream-app-mode",
        "expense-tracker-auto-rules": "expenstream-auto-rules",
      };
      // Migrate expense-tracker-settings and per-user variants
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key?.startsWith("expense-tracker-settings")) {
          const newKey = key.replace("expense-tracker-settings", "expenstream-settings");
          keyMap[key] = newKey;
        }
      }
      for (const [oldKey, newKey] of Object.entries(keyMap)) {
        const val = localStorage.getItem(oldKey);
        if (val !== null && localStorage.getItem(newKey) === null) {
          localStorage.setItem(newKey, val);
        }
      }
      localStorage.setItem("expenstream-migrated", "1");
    }
  }, []);

  // Show tutorial for first-time authenticated users
  useEffect(() => {
    if (hydrated && isAuthenticated) {
      const seen = localStorage.getItem("expenstream-tutorial-seen");
      if (!seen) setShowTutorial(true);
    }
  }, [hydrated, isAuthenticated]);

  // Don't render any app content until hydrated
  if (!hydrated) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ background: 'var(--background)' }}>
        <div role="status" aria-label="Loading ExpenStream">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-brand border-t-transparent" aria-hidden="true" />
          <span className="sr-only">Loading…</span>
        </div>
      </div>
    );
  }

  // Show auth landing page for unauthenticated users
  if (!isAuthenticated) {
    return (
      <AuthModal
        onComplete={(salary) => {
          if (salary) updateSettings({ salary });
          markOnboarded();
        }}
      />
    );
  }

  return (
    <div className="app-shell fixed inset-0 flex flex-col">
      <AppShellInner hideBottomNav={hideBottomNav}>{children}</AppShellInner>
      {pinLock.isLocked && (
        <PinLock
          onVerify={pinLock.verifyPin}
        />
      )}
      {showTutorial && (
        <WelcomeTutorial
          onComplete={() => {
            setShowTutorial(false);
            localStorage.setItem("expenstream-tutorial-seen", "1");
          }}
          onSetup={(currency, budget) => {
            const updates: Record<string, unknown> = {};
            if (currency) updates.currency = currency;
            if (budget > 0) updates.salary = budget;
            if (Object.keys(updates).length > 0) {
              updateSettings(updates as Parameters<typeof updateSettings>[0]);
            }
          }}
        />
      )}
    </div>
  );
}
