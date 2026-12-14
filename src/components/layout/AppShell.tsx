"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { SyncDeadLetterBanner } from "@/components/sync/SyncDeadLetterBanner";
import { CalculationsProvider } from "@/contexts/CalculationsContext";
import { onWorkspaceAccessDenied } from "@/lib/syncEngine";
import { usePinLock } from "@/hooks/usePinLock";
import { useSettings } from "@/hooks/useSettings";
import { SignInScreen, PENDING_BUDGET_KEY } from "@/components/welcome/SignInScreen";
import { FirstRun, FIRST_RUN_EVENT, TOUR_EVENT } from "@/components/welcome/FirstRun";
import { PinUnlock } from "@/components/welcome/PinUnlock";
import { WishBoughtPrompt } from "@/components/wishlist/WishBoughtPrompt";
import { waitForFirstPull } from "@/lib/syncEngine";
import { _getSnapshot as getSettingsSnapshot } from "@/hooks/settingsStore";
import { readStorySeen, subscribeStorySeen, markStorySeen } from "@/lib/features";
import { db } from "@/lib/db";
import "@/components/paper/paper.css";

/** Set once the first-run budget question has been answered or skipped.
 *  The old tutorial's key, so nobody who saw that is asked again. */
const SETUP_KEY = "expenstream-tutorial-seen";

interface AppShellProps {
  children: React.ReactNode;
}

const noSubscribe = () => () => {};

/**
 * False for the server render and the pass that hydrates it, true after —
 * and true at once for every screen mounted once the app is running, so a
 * change of page never blanks to paper first. Read from React itself rather
 * than set in an effect: the old flag cost a second render of the whole
 * app on every start.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

/**
 * Whether this device has been through first run, as a tiny store: writing
 * it re-renders the shell without the shell keeping its own copy in state.
 * A budget waiting from the sign-in screen counts as answered — the effect
 * below applies it, and the question must not flash up meanwhile.
 */
const SETUP_EVENT = "es:setup-seen";

function readSetupSeen(): boolean {
  try {
    return localStorage.getItem(SETUP_KEY) !== null || localStorage.getItem(PENDING_BUDGET_KEY) !== null;
  } catch {
    return true; // no storage: don't ask
  }
}

function subscribeSetupSeen(onChange: () => void) {
  window.addEventListener(SETUP_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(SETUP_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function markSetupSeen() {
  try {
    localStorage.setItem(SETUP_KEY, "1");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(SETUP_EVENT));
}

/**
 * What every screen sits inside: who you are, whether you are let in, and
 * the money context the screens read from.
 *
 * Every screen is paper now and brings its own navigation (the dock), so
 * the shell no longer draws a sidebar, a bottom bar, a route transition or
 * its own add form. On a wide screen the paper column simply sits centred
 * on the desk.
 */
export function AppShell({ children }: AppShellProps) {
  const { isAuthenticated, logout } = useAuth();
  const { settings, updateSettings } = useSettings();
  const pinLock = usePinLock();
  // Once the app has started in this tab, a change of page is a client
  // render and must not blank to paper first — that flash read as every
  // screen "loading". Only the very first, server-rendered paint waits.
  const hydrated = useHydrated();
  const setupSeen = useSyncExternalStore(subscribeSetupSeen, readSetupSeen, () => true);
  /** Opened again from Today's "no budget yet" panel. */
  const [setupAsked, setSetupAsked] = useState(false);
  /** Set once the first run has saved its answers: from then on only the
   *  person closes it, so the budget arriving does not snatch away the
   *  screen that shows what it means. */
  const [setupPinned, setSetupPinned] = useState(false);
  /** The opening page on its own, from You → What's in ExpenStream. */
  const [touring, setTouring] = useState(false);
  /** Whether this device has shown the story yet. */
  const storySeen = useSyncExternalStore(subscribeStorySeen, readStorySeen, () => true);
  /** A brand-new account that skipped the questions (its budget came from
   *  the sign-in screen) still gets the story once. */
  const [storyDue, setStoryDue] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);

  // First run: asked once per device, and never of someone who already has
  // a budget (a returning user on a new device). Worked out, not stored.
  const needsSetup =
    hydrated && isAuthenticated && (setupAsked || setupPinned || (!setupSeen && !(settings.salary > 0)));

  useEffect(() => {
    migrateOldKeys();
  }, []);

  // A budget entered on the sign-in screen, before the account existed, is
  // applied here, so the first run isn't asked for it again.
  useEffect(() => {
    if (!hydrated || !isAuthenticated) return;

    let pending: string | null = null;
    try {
      pending = localStorage.getItem(PENDING_BUDGET_KEY);
    } catch {
      /* no storage */
    }
    if (pending) {
      try {
        const p = JSON.parse(pending) as { salary?: number; currency?: string };
        const updates: { salary?: number; currency?: string } = {};
        if (typeof p.salary === "number" && p.salary > 0) updates.salary = p.salary;
        if (p.currency) updates.currency = p.currency;
        // The sign-in screen asks everyone on a fresh install — including
        // someone reinstalling, whose account already has a budget. So wait
        // for the account's settings, and only fill in a budget it lacks.
        if (Object.keys(updates).length) {
          void Promise.race([waitForFirstPull(), new Promise((r) => setTimeout(r, 10_000))]).then(() => {
            if (!(getSettingsSnapshot().salary > 0)) void updateSettings(updates);
          });
        }
      } catch {
        /* malformed: nothing to apply */
      }
      try {
        localStorage.removeItem(PENDING_BUDGET_KEY);
      } catch {
        /* ignore */
      }
      markSetupSeen();
    }
  }, [hydrated, isAuthenticated, updateSettings]);

  // The story is for someone new, on their first sign-in. Someone who
  // needs the questions gets it as the questions' first page. Otherwise,
  // once the account's entries have arrived: none at all means a new
  // account, so show it; any means a returning person on a new device,
  // who doesn't need telling — mark it seen.
  useEffect(() => {
    if (!hydrated || !isAuthenticated || storySeen || needsSetup) return;
    let live = true;
    void Promise.race([waitForFirstPull(), new Promise((r) => setTimeout(r, 10_000))])
      .then(() => db.expenses.count())
      .then((n) => {
        if (!live) return;
        if (n === 0) setStoryDue(true);
        else markStorySeen();
      })
      .catch(() => {
        /* no local store: skip it */
      });
    return () => {
      live = false;
    };
  }, [hydrated, isAuthenticated, storySeen, needsSetup]);

  useEffect(() => onWorkspaceAccessDenied(() => setAccessDenied(true)), []);

  // Today's "no budget yet" panel asks for the first run again; You asks
  // for the opening page on its own.
  useEffect(() => {
    const open = () => setSetupAsked(true);
    const tour = () => setTouring(true);
    window.addEventListener(FIRST_RUN_EVENT, open);
    window.addEventListener(TOUR_EVENT, tour);
    return () => {
      window.removeEventListener(FIRST_RUN_EVENT, open);
      window.removeEventListener(TOUR_EVENT, tour);
    };
  }, []);

  // Paper underneath while the client takes over, so there is no flash of
  // a different background before the first screen paints.
  if (!hydrated) {
    return (
      <div className="es-home" style={{ minHeight: "100dvh" }} role="status" aria-label="Loading ExpenStream" />
    );
  }

  if (!isAuthenticated) return <SignInScreen />;

  return (
    <div className="app-shell">
      <a href="#main-content" className="es-skip">
        Skip to main content
      </a>
      <ErrorBoundary>
        <CalculationsProvider>
          {accessDenied && (
            <div className="es-home" role="alert" style={{ minHeight: 0, position: "sticky", top: 0, zIndex: 50 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "calc(10px + env(safe-area-inset-top, 0px)) 16px 10px",
                  background: "var(--card)",
                  borderBottom: "1px solid var(--rule)",
                  fontSize: 13.5,
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: 4, background: "var(--over)", flex: "none" }} />
                <span style={{ flex: 1 }}>You no longer have access to this workspace, so syncing has stopped.</span>
                <button type="button" className="es-btn" onClick={() => setAccessDenied(false)} style={{ fontWeight: 650, padding: 8 }}>
                  OK
                </button>
              </div>
            </div>
          )}
          <SyncDeadLetterBanner />
          <main id="main-content" className="es-desk-main">
            {children}
          </main>
        </CalculationsProvider>
      </ErrorBoundary>

      {needsSetup && (
        <FirstRun
          start={setupAsked || storySeen ? "setup" : "intro"}
          onCommit={() => setSetupPinned(true)}
          onDone={() => {
            setSetupPinned(false);
            setSetupAsked(false);
            markSetupSeen();
          }}
        />
      )}

      {storyDue && !storySeen && !needsSetup && <FirstRun start="story" onDone={() => setStoryDue(false)} />}
      {touring && !needsSetup && <FirstRun start="tour" onDone={() => setTouring(false)} />}

      <WishBoughtPrompt />

      {pinLock.isLocked && (
        <PinUnlock
          onVerify={pinLock.verifyPin}
          onSignOut={() => {
            pinLock.disablePin();
            void logout();
          }}
        />
      )}
    </div>
  );
}

/** One-time copy of the app's old storage keys (spendly-*, expense-tracker-*). */
function migrateOldKeys() {
  try {
    if (localStorage.getItem("expenstream-migrated")) return;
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
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith("expense-tracker-settings")) {
        keyMap[key] = key.replace("expense-tracker-settings", "expenstream-settings");
      }
    }
    for (const [oldKey, newKey] of Object.entries(keyMap)) {
      const val = localStorage.getItem(oldKey);
      if (val !== null && localStorage.getItem(newKey) === null) localStorage.setItem(newKey, val);
    }
    localStorage.setItem("expenstream-migrated", "1");
  } catch {
    /* storage unavailable: nothing to migrate */
  }
}
