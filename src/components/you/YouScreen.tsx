"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { usePinLock } from "@/hooks/usePinLock";
import { useTheme } from "@/components/providers/ThemeProvider";
import { useAuth } from "@/components/providers/AuthProvider";
import { HomeDock } from "@/components/home/HomeDock";
import { HomeToast } from "@/components/home/HomeToast";
import { MorphExpenseForm } from "@/components/home/MorphExpenseForm";
import { useQuickAdd } from "@/components/home/useQuickAdd";
import { Stamp } from "@/components/paper/Stamp";
import { usePageEnter } from "@/components/paper/usePageEnter";
import { useYouLedger } from "./useYouLedger";
import { useEveningNudge } from "./useEveningNudge";
import { saveLine, useSaveStatus } from "@/hooks/useSaveStatus";
import { ActionRow, Btn, Group, Row, Switch } from "./parts";
import { TOUR_EVENT } from "@/components/welcome/FirstRun";
import { SETUP_CLOSED, setupCardState, withoutMarker } from "@/lib/onboarding";
import { _getSnapshot as getSettingsSnapshot } from "@/hooks/settingsStore";
import { PhotoMount } from "./PhotoMount";
import { useLayoutTier, useStandingDock } from "@/hooks/useLayoutTier";
import "@/components/paper/paper.css";

/**
 * You.
 *
 * The old screen had fourteen sections across four zones, a search field
 * and a row of jump chips — and the search and the chips only existed
 * because there were fourteen sections. Seven of them are gone, and what
 * is left is ordered by how often anyone touches it: money first, the app
 * and your data after it, the account last.
 *
 * That order is the opposite of the usual one, deliberately. The top of a
 * long scroll is the hardest place to reach on a phone, and the account
 * block is the least-changed thing on the page. This way it opens on what
 * you came to change.
 */
const MONTH_ABBR = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** Nothing stamped by hand lands square — and no two land the same. */
const TILTS = [-7, 5, -3, 8, -6, 4, -8, 6, -2];
const now0 = new Date();
const thisMonthKey = `${now0.getFullYear()}-${String(now0.getMonth() + 1).padStart(2, "0")}`;

export function YouScreen() {
  /** An iPad wide enough for the standing dock: card left, settings right. */
  const standing = useStandingDock();
  const tier = useLayoutTier();
  const { settings, updateSettings } = useSettings();
  const { formatCurrency } = useCurrency();
  const { theme, setTheme } = useTheme();
  const { isEnabled: pinOn } = usePinLock();
  const { user, logout } = useAuth();
  const router = useRouter();
  // The plus in the dock opens the form here rather than carrying the
  // user to Home to press it a second time.
  const quick = useQuickAdd();
  const you = useYouLedger();
  const [busy, setBusy] = useState(false);

  const enter = usePageEnter();
  const sync = saveLine(useSaveStatus());
  const nudge = useEveningNudge();
  const nudgeOn = nudge.on;
  const nudgeBusy = nudge.busy;
  const nudgeMsg = nudge.message;
  const toggleNudge = nudge.toggle;

  const work = settings.businessMode ?? false;
  // Nothing to boast about in the first week: a stamp reading "keeping it
  // since 2024" on an account four days old is worth less than no stamp,
  // and it spends the one the page has.
  const earned = you.monthsKept >= 2;

  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
      router.push("/");
    } finally {
      setBusy(false);
    }
  };

  /** Sign in & security. On a phone it sits above Sign out. On an iPad it
      moves so the columns end level: to the foot of the first settings
      column where the settings run two-up (upright, and a 13-inch held
      sideways), under the card where they run one-up (an 11-inch sideways). */
  const account = (
    <Group label="Account" delay=".26s">
      <Row href="/settings/security" label="Sign in & security" sub="Password, two-step, your devices" value="" />
    </Group>
  );

  return (
    <div className="es-home" style={{ minHeight: "100dvh", backgroundColor: "var(--paper)" }}>
      <div
        // Landscape iPad: card left, settings right (es-you). Portrait:
        // the card on top, the settings two-up under it (es-you-col).
        className={standing ? `${enter} es-you` : `${enter} es-you es-you-col`}
        style={{
          // width + border-box, not margin auto alone: `margin: 0 auto`
          // on a column flex item turns off the stretch that would have
          // sized it to the screen, and it takes its max-content width
          // instead — 430 on a 390 phone, clipped by the shell.
          width: "100%",
          // 430 on a phone, wider on an iPad (paper.css, --es-col).
          maxWidth: "var(--es-col, 430px)",
          marginInline: "auto",
          boxSizing: "border-box",
          padding: "24px 20px calc(118px + env(safe-area-inset-bottom, 0px))",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        {/* The card and its heading: the left-hand side on an iPad. */}
        <div className="es-you-side">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 4px", margin: "0 0 -3px" }}>
          <h1 className="es-display" style={{ fontSize: 28, margin: 0, letterSpacing: "-0.6px" }}>
            You
          </h1>
          {earned && you.since && (
            <Stamp lead="Keeping it" tilt={-7} delay={0.55} size={13}>
              SINCE {you.since.slice(-4)}
            </Stamp>
          )}
        </div>

        {/* The one big figure of this screen: what is yours each month, once
            the repeating payments are taken out of what comes in. */}
        {you.budget > 0 && (
          <div className="es-fade" style={{ padding: "0 4px", margin: "2px 0 4px" }}>
            <p className="es-mono" style={{ margin: 0, fontSize: 12, letterSpacing: 1.5, textTransform: "uppercase", color: "var(--ink-3)" }}>
              Yours each month
            </p>
            <p className="es-display" style={{ margin: "4px 0 0", fontSize: 56, lineHeight: 1, letterSpacing: "-1.6px" }}>
              {formatCurrency(Math.max(0, Math.round(you.budget - you.recurringTotal)))}
            </p>
            <p style={{ margin: "8px 0 0", fontSize: 14.5, lineHeight: 1.4, color: "var(--ink-3)" }}>
              {formatCurrency(Math.round(you.budget))} comes in{you.recurringTotal > 0 ? `, ${formatCurrency(Math.round(you.recurringTotal))} is spoken for.` : "."}
            </p>
          </div>
        )}

        {/* The member card: your photo in a polaroid, and one stamp a
            month — ink where it came in under, red where it went over,
            dashed for the month still going. A run of good months reads
            at a glance, and so does the one that broke it. */}
        <section className="es-fade" style={{ animationDelay: ".04s" }}>
          <div className="es-perf" />
          <Link href="/settings/account" className="es-member" aria-label={`${user?.name ?? "Your account"}, account`}>
            <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
              <span className="es-polaroid" aria-hidden="true">
                <PhotoMount src={user?.avatarUrl} size={standing ? 104 : 60} />
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="es-display" style={{ display: "block", fontSize: 21, lineHeight: 1.05 }}>
                  {user?.name ?? "Your account"}
                </span>
                <span style={{ display: "block", fontSize: 12.5, color: "var(--ink-3)", marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {user?.email ?? "Not signed in"}
                </span>
              </span>
              <span className="es-arr" aria-hidden="true">
                →
              </span>
            </span>
            {you.monthsKept > 0 && (
              <>
                <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderTop: "1px dashed var(--rule)", paddingTop: 12 }}>
                  <span className="es-grp">Months kept</span>
                  <span className="es-mono" style={{ fontSize: 12, color: "var(--ink)" }}>
                    {you.monthsUnder} of {you.monthsKept} under · {you.entries.toLocaleString()} entries
                  </span>
                </span>
                <span className="es-month-stamps" role="img" aria-label={`${you.monthsUnder} of ${you.monthsKept} months under budget`}>
                  {you.marks.slice(-9).map((m, i, all) => {
                    const now = i === all.length - 1 && m.key === thisMonthKey;
                    return (
                      <span key={m.key} className="es-month-stamp" data-state={now ? "going" : m.over ? "over" : "under"} style={{ "--tilt": `${TILTS[i % TILTS.length]}deg`, animationDelay: `${0.2 + i * 0.05}s` } as React.CSSProperties}>
                        {MONTH_ABBR[Number(m.key.slice(5)) - 1]}
                        <span className="es-stamp-word" aria-hidden="true">
                          {now ? "GOING" : m.over ? "OVER" : "UNDER"}
                        </span>
                      </span>
                    );
                  })}
                </span>
                {/* On an iPad the card runs the full height, and signs off
                    with what it has counted. */}
                {you.since && (
                  <span className="es-member-foot">
                    <span className="es-grp">Entries</span>
                    <span className="es-mono" style={{ fontSize: 12.5, color: "var(--ink)" }}>
                      {you.entries.toLocaleString()} since {you.since.split(" ")[0]}
                    </span>
                  </span>
                )}
              </>
            )}
          </Link>
        </section>
        {tier === "desk" && <div className="es-you-acct-side">{account}</div>}
        </div>

        {/* On an iPad this is the right-hand side, in two columns; on a
            phone the wrapper draws no box. */}
        <div className="es-you-list">
        <Group label="Money" delay=".1s">
          <Row
            href="/settings/budget"
            label="What comes in"
            sub={
              you.monthOverride != null && you.monthOverride !== you.budget
                ? `${new Date().toLocaleString("en", { month: "long" })}: ${formatCurrency(Math.round(you.monthOverride))}`
                : undefined
            }
            value={formatCurrency(you.budget)}
            figure
          />
          <Row
            href="/settings/categories"
            label="Categories"
            value={`${you.categoryCount} · ${you.cappedCount} capped`}
          />
          <Row
            href="/settings/recurring"
            label="Repeating"
            value={you.recurringCount ? `${formatCurrency(you.recurringTotal)} a month` : "None yet"}
          />
          <Row href="/settings/currency" label="Currency" value={settings.currency} />
          {setupCardState(settings).open && (
            <ActionRow
              label="Finish setting up"
              sub="EMI, SIP and rent"
              onClick={() => {
                const list = getSettingsSnapshot().dismissedRecurringSuggestions ?? [];
                if (list.includes(SETUP_CLOSED)) void updateSettings({ dismissedRecurringSuggestions: withoutMarker(list, SETUP_CLOSED) });
                router.push("/");
              }}
            />
          )}
        </Group>

        <Group label="Plans" delay=".12s">
          <Row
            href="/wishlist"
            label="Wishlist"
            sub="What you'd like, and when it fits"
            value={settings.wishlist?.length ? `${settings.wishlist.length} ${settings.wishlist.length === 1 ? "thing" : "things"}` : "Empty"}
          />
          <Row href="/year" label="Your year" sub="The year on paper, to keep or share" value={String(new Date().getFullYear())} />
        </Group>

        <Group label="Work" delay=".14s">
          <div className="es-srow" style={{ padding: "4px 0" }}>
            <span style={{ flex: 1, fontSize: 14.5 }}>
              Work ledger
              <br />
              <span style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
                {work ? "Showing in the dock, beside Month" : "A second book, for money owed to you"}
              </span>
            </span>
            <span style={{ fontSize: 13.5, color: "var(--ink-3)" }}>{work ? "On" : "Off"}</span>
            <Switch on={work} label="Work ledger" onToggle={() => updateSettings({ businessMode: !work })} />
          </div>
        </Group>
        {(tier === "tablet" || tier === "wide") && account}

        <div className="es-you-break">
        <Group label="The app" delay=".18s">
          <div className="es-srow">
            <span style={{ flex: 1, fontSize: 14.5 }}>Paper</span>
            <span
              style={{
                display: "inline-flex",
                gap: 3,
                padding: 3,
                borderRadius: 10,
                background: "var(--paper)",
              }}
            >
              {(["light", "dark", "system"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  className="es-btn es-mono"
                  onClick={() => setTheme(t)}
                  style={{
                    padding: "7px 11px",
                    borderRadius: 7,
                    fontSize: 11,
                    letterSpacing: "1.3px",
                    textTransform: "uppercase",
                    background: theme === t ? "var(--ink)" : "transparent",
                    color: theme === t ? "var(--paper)" : "var(--ink-3)",
                    transition: "background .2s, color .2s",
                  }}
                >
                  {t === "system" ? "Auto" : t}
                </button>
              ))}
            </span>
          </div>
          <ActionRow
            label="What's in ExpenStream"
            sub="Watch the half-minute tour again"
            onClick={() => window.dispatchEvent(new Event(TOUR_EVENT))}
          />
          <Row
            href="/settings/lock"
            label="Lock with a PIN"
            sub="Asked for after a few minutes away"
            value={pinOn ? "On" : "Off"}
          />
          <div className="es-srow">
            <span style={{ flex: 1, fontSize: 14.5 }}>
              Notifications
              <br />
              <span style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
                Evening nudge, bills due and more
              </span>
            </span>
            <span style={{ fontSize: 13.5, color: "var(--ink-3)" }}>{nudgeOn ? "On" : "Off"}</span>
            <Switch on={nudgeOn} label="Notifications" onToggle={() => void toggleNudge()} disabled={nudgeBusy} />
          </div>
          {nudgeMsg && (
            <p role="alert" style={{ fontSize: 12, color: "var(--over)", margin: "0 0 10px" }}>
              {nudgeMsg}
            </p>
          )}
          <Row
            href="/settings/notifications"
            label="Which ones arrive"
            sub="Pick the kinds, hide amounts"
          />
        </Group>
        </div>

        <section className="es-fade" style={{ animationDelay: ".22s" }}>
          <p className="es-grp">Your data</p>
          {/* Where your changes are, said quietly: anyone can check, nobody
              is interrupted to be told. */}
          <p
            role="status"
            aria-live="polite"
            style={{ display: "flex", alignItems: "center", gap: 8, margin: "0 5px 10px", fontSize: 12.5, color: "var(--ink-3)" }}
          >
            <span
              aria-hidden="true"
              className={sync.tone === "wait" ? "es-pulse" : undefined}
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                flex: "none",
                background: sync.tone === "ok" ? "var(--ok)" : sync.tone === "look" ? "var(--over)" : "var(--ink-4)",
              }}
            />
            {sync.text}
          </p>
          <div className="es-set">
            <Row href="/settings/data#copy" label="Take a copy" value="Spreadsheet" />
            <Row href="/settings/data#import" label="Bring in a CSV" value="Copy or bank" />
          </div>
          {/* Out of the card on purpose. It was one mis-tap from Take a
              copy, in the same weight, with the same arrow. */}
          <div style={{ padding: "17px 5px 0" }}>
            <Link href="/settings/data#delete" className="es-hit" style={{ display: "inline-block", fontSize: 13.5, color: "var(--over)", textDecoration: "none" }}>
              Delete everything
            </Link>
            <p style={{ fontSize: 11.5, color: "var(--ink-3)", margin: "4px 0 0" }}>
              {you.entries.toLocaleString()} entries and every setting you have chosen. There is no
              undo.
            </p>
          </div>
        </section>

        {(tier === "phone" || tier === "desk") && <div className="es-you-acct-end">{account}</div>}

        <footer className="es-fade" style={{ animationDelay: ".3s", padding: "0 4px", display: "flex", flexDirection: "column", gap: 11 }}>
          <Btn onClick={signOut} disabled={busy} style={{ width: "100%" }}>
            {busy ? "Signing out…" : "Sign out"}
          </Btn>
          <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
            <Link href="/privacy" className="es-hit" style={{ display: "inline-block", fontSize: 11.5, color: "var(--ink-3)", textDecoration: "none" }}>
              Privacy
            </Link>
            <Link href="/terms" className="es-hit" style={{ display: "inline-block", fontSize: 11.5, color: "var(--ink-3)", textDecoration: "none" }}>
              Terms
            </Link>
          </div>
        </footer>
        </div>
      </div>

      {quick.toast && <HomeToast text={quick.toast.text} color={quick.toast.color} />}

      <HomeDock
        morphingOrigin={quick.morphingOrigin}
        onAdd={quick.handleAdd}
      />

      <MorphExpenseForm
        seed={quick.seed}
        open={quick.open}
        ledger={quick.ledger}
        symbol={quick.symbol}
        formatCurrency={quick.formatCurrency}
        onClose={quick.closeForm}
        onSave={quick.handleSave}
        // Nothing on this page is an expense, so the form never opens on one
        // to delete.
        onDelete={() => {}}
      />
    </div>
  );
}
