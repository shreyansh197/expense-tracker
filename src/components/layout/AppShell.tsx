"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/providers/AuthProvider";
import { useDayRollover } from "@/hooks/useDayRollover";
import { ErrorBoundary } from "@/components/ui/ErrorBoundary";
import { SyncDeadLetterBanner } from "@/components/sync/SyncDeadLetterBanner";
import { CalculationsProvider } from "@/contexts/CalculationsContext";
import { onWorkspaceAccessDenied } from "@/lib/syncEngine";
import { usePinLock } from "@/hooks/usePinLock";
import { useSettings } from "@/hooks/useSettings";
import { SignInScreen, PENDING_BUDGET_KEY } from "@/components/welcome/SignInScreen";
import { InstallPrompt } from "@/components/pwa/InstallPrompt";
import { FirstRun, FIRST_RUN_EVENT, TOUR_EVENT } from "@/components/welcome/FirstRun";
import { PinUnlock } from "@/components/welcome/PinUnlock";
import { WishBoughtPrompt } from "@/components/wishlist/WishBoughtPrompt";
import { waitForFirstPull } from "@/lib/syncEngine";
import { _getSnapshot as getSettingsSnapshot, isSeeded, waitForSeeded } from "@/hooks/settingsStore";
import { isLeavingForGood, subscribeLeaving } from "@/lib/localWipe";
import { readStorySeen, subscribeStorySeen, markStorySeen } from "@/lib/features";
import { db } from "@/lib/db";
import { getActiveWorkspaceId } from "@/lib/authClient";
import {
  SIGNED_IN_BEFORE_KEY,
  clearPendingBudget,
  isReturningAccount,
  readPendingBudget,
  setupFromSignIn,
  spentAnswer,
  stashPendingBudget,
  type PendingBudget,
} from "@/lib/onboarding";
import "@/components/paper/paper.css";

/** Base of the key set once a person has answered or skipped first run. It is
 *  kept per user ("-<id>"), so a second account on the same device is asked too. */
const SETUP_KEY = "expenstream-tutorial-seen";
const setupKey = (uid: string) => `${SETUP_KEY}-${uid}`;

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
 * Kept per user. A new account that answered on the sign-in screen is set up
 * from that answer (see the classification below) and marked seen, so it is
 * never asked a second time.
 */
const SETUP_EVENT = "es:setup-seen";

function readSetupSeen(uid: string | null | undefined): boolean {
  if (!uid) return true; // nobody signed in: nothing to ask
  try {
    return localStorage.getItem(setupKey(uid)) !== null;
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

function markSetupSeen(uid: string | null | undefined) {
  try {
    if (uid) localStorage.setItem(setupKey(uid), "1");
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
  const { isAuthenticated, logout, user } = useAuth();
  const uid = user?.id ?? null;
  const { updateSettings } = useSettings();
  const pinLock = usePinLock();
  // "Today" and the month follow the clock while the app stays open.
  useDayRollover();
  // Once the app has started in this tab, a change of page is a client
  // render and must not blank to paper first — that flash read as every
  // screen "loading". Only the very first, server-rendered paint waits.
  const hydrated = useHydrated();
  const leaving = useSyncExternalStore(subscribeLeaving, isLeavingForGood, () => false);
  const setupSeen = useSyncExternalStore(subscribeSetupSeen, () => readSetupSeen(uid), () => true);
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
  /** A brand-new account that answered on the sign-in screen (it is already
   *  set up) gets the story once, with nothing asked. */
  const [storyDue, setStoryDue] = useState(false);
  /** First run just finished in this session: Today is up, so the Add to Home Screen sheet may show. */
  const [installReady, setInstallReady] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);

  /** Whether this account has anything of its own yet. Decided once per
   *  signed-in user, after the account's first pull, so a returning user on a
   *  new device is never asked (and never has their lists overwritten). */
  const [accountState, setAccountState] = useState<{ uid: string | null; kind: "new" | "returning" }>({ uid: null, kind: "new" });
  const account: "unknown" | "new" | "returning" = accountState.uid && accountState.uid === uid ? accountState.kind : "unknown";
  const checkedFor = useRef<string | null>(null);
  // Bumped when the account's own settings had not arrived in time, so the check runs again.
  const [checkTick, setCheckTick] = useState(0);

  // First run's question: asked once per user, only of a brand-new account
  // that never answered on the sign-in screen. Worked out, not stored.
  const needsSetup =
    hydrated && isAuthenticated && (setupAsked || setupPinned || (!setupSeen && account === "new"));

  useEffect(() => {
    migrateOldKeys();
  }, []);

  // This device has had an account: the sign-in screen opens on "Welcome back".
  useEffect(() => {
    if (!isAuthenticated) return;
    try {
      localStorage.setItem(SIGNED_IN_BEFORE_KEY, "1");
    } catch {
      /* no storage: the sign-in screen asks as for a new device */
    }
  }, [isAuthenticated]);

  // Decide whether this is a new or a returning account, once the account's
  // settings have had their chance to arrive. What comes in each month,
  // entered on the sign-in screen, is applied after that check (so it cannot
  // make a new account look returning): a new account is set up from it, once,
  // and is not asked again; a returning one only gets it if it has no budget.
  useEffect(() => {
    if (!uid) {
      checkedFor.current = null;
      return;
    }
    if (!hydrated || !isAuthenticated || checkedFor.current === uid) return;
    checkedFor.current = uid;

    let updates: { salary?: number; currency?: string } = {};
    // "Since the 1st", answered with the income. Not a settings field, so it
    // never goes into `updates` (written as-is for a returning account): it
    // rides beside it to setupFromSignIn, which keeps it as a marker.
    let spentSoFar: number | undefined;
    try {
      const pending = localStorage.getItem(PENDING_BUDGET_KEY);
      if (pending) {
        const p = JSON.parse(pending) as PendingBudget;
        if (typeof p.salary === "number" && p.salary > 0) updates.salary = p.salary;
        if (p.currency) updates.currency = p.currency;
        spentSoFar = spentAnswer(p.spentSoFar);
      }
    } catch {
      /* no storage, or malformed: nothing to apply */
    }
    try {
      localStorage.removeItem(PENDING_BUDGET_KEY);
    } catch {
      /* ignore */
    }
    // Held per account from here on, so a retry (or a reload before the
    // first question is answered) still finds it.
    if (Object.keys(updates).length) stashPendingBudget(uid, { ...updates, ...(spentSoFar !== undefined ? { spentSoFar } : {}) });
    else {
      const held = readPendingBudget(uid);
      if (held) {
        updates = { ...(held.salary ? { salary: held.salary } : {}), ...(held.currency ? { currency: held.currency } : {}) };
        spentSoFar = spentAnswer(held.spentSoFar);
      }
    }

    void Promise.race([waitForFirstPull(), new Promise((r) => setTimeout(r, 10_000))])
      .then(async () => {
        const wid = getActiveWorkspaceId();
        return wid ? db.expenses.where("workspaceId").equals(wid).count() : 0;
      })
      .catch(() => 0)
      .then(async (count) => {
        if (checkedFor.current !== uid) return;
        // Until this account's own settings are here, "empty" proves nothing:
        // a returning user on a slow pull would be taken for a new one.
        if (!isSeeded() && !(await waitForSeeded(20_000))) {
          if (checkedFor.current === uid) {
            checkedFor.current = null;
            setCheckTick((n) => n + 1);
          }
          return;
        }
        if (checkedFor.current !== uid) return;
        const returning = isReturningAccount(getSettingsSnapshot(), count);
        // The sign-in screen asks everyone on a fresh install — including
        // someone reinstalling, whose account already has a budget. So only
        // fill in a budget the account lacks.
        if (returning && Object.keys(updates).length) {
          if (!(getSettingsSnapshot().salary > 0)) void updateSettings(updates);
        }
        // A new account that answered on the sign-in screen is set up from
        // that answer, in one write, now that its own settings are here.
        const fromSignIn = returning ? null : setupFromSignIn(getSettingsSnapshot(), { ...updates, spentSoFar }, new Date());
        if (fromSignIn) {
          void updateSettings(fromSignIn);
          clearPendingBudget(uid);
          markSetupSeen(uid);
        }
        if (returning) {
          clearPendingBudget(uid);
          markSetupSeen(uid);
        }
        setAccountState({ uid, kind: returning ? "returning" : "new" });
      });
  }, [hydrated, isAuthenticated, uid, updateSettings, checkTick]);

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

  // The account is gone and the device is being cleared: nothing may read the
  // database as it goes, so every screen unmounts first.
  if (leaving) {
    return (
      <div className="es-home" role="status" style={{ minHeight: "100dvh", display: "grid", placeItems: "center", fontSize: 15, color: "var(--ink-3)" }}>
        Deleting your account…
      </div>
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
          fresh={account === "new"}
          onCommit={() => setSetupPinned(true)}
          onDone={() => {
            setSetupPinned(false);
            setSetupAsked(false);
            markSetupSeen(uid);
            setInstallReady(true);
          }}
        />
      )}

      {storyDue && !storySeen && !needsSetup && <FirstRun start="story" onDone={() => { setStoryDue(false); setInstallReady(true); }} />}
      {touring && !needsSetup && <FirstRun start="tour" onDone={() => setTouring(false)} />}

      <WishBoughtPrompt />
      <InstallPrompt ready={installReady && !needsSetup && !pinLock.isLocked} />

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
