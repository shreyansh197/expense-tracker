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
import { Btn, Group, Row, Switch } from "./parts";
import { PhotoMount } from "./PhotoMount";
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
export function YouScreen() {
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

  return (
    <div className="es-home" style={{ minHeight: "100dvh", background: "var(--paper)" }}>
      <div
        className={enter}
        style={{
          // width + border-box, not margin auto alone: `margin: 0 auto`
          // on a column flex item turns off the stretch that would have
          // sized it to the screen, and it takes its max-content width
          // instead — 430 on a 390 phone, clipped by the shell.
          width: "100%",
          maxWidth: 430,
          marginInline: "auto",
          boxSizing: "border-box",
          padding: "24px 20px calc(118px + env(safe-area-inset-bottom, 0px))",
          display: "flex",
          flexDirection: "column",
          gap: 16,
        }}
      >
        <h1
          className="es-display"
          style={{ fontSize: 28, margin: "0 0 -3px", padding: "0 4px", letterSpacing: "-0.6px" }}
        >
          You
        </h1>

        {earned && (
          <section className="es-fade" style={{ animationDelay: ".04s" }}>
            <div className="es-set" style={{ padding: "13px 16px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {/* One mark a month, hollow where it went over. Three
                      numbers cannot show where a run of good months
                      broke; a row of marks does it at a glance. */}
                  <div style={{ display: "flex", gap: 3.5, alignItems: "center", flexWrap: "wrap" }}>
                    {you.marks.map((m) => (
                      <span
                        key={m.key}
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          flex: "none",
                          background: m.over ? "transparent" : "var(--ink)",
                          boxShadow: m.over ? "inset 0 0 0 1.5px var(--over)" : "none",
                        }}
                      />
                    ))}
                  </div>
                  <p style={{ fontSize: 12.5, color: "var(--ink-3)", margin: "10px 0 0" }}>
                    <span className="es-mono" style={{ color: "var(--ink)", fontWeight: 600 }}>
                      {you.monthsUnder} of {you.monthsKept}
                    </span>{" "}
                    months under budget · {you.entries.toLocaleString()} entries
                  </p>
                </div>
                {you.since && (
                  <Stamp lead="Keeping it" tilt={-7} delay={0.55} size={13}>
                    SINCE {you.since.slice(-4)}
                  </Stamp>
                )}
              </div>
            </div>
          </section>
        )}

        <Group label="Money" delay=".1s">
          <Row href="/settings/budget" label="Monthly budget" value={formatCurrency(you.budget)} figure />
          <Row
            href="/settings/categories"
            label="Categories"
            value={`${you.categoryCount} · ${you.cappedCount} capped`}
          />
          <Row
            href="/settings/recurring"
            label="Recurring"
            value={you.recurringCount ? `${formatCurrency(you.recurringTotal)} a month` : "None yet"}
          />
          <Row href="/settings/currency" label="Currency" value={settings.currency} />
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
          <Row
            href="/settings/lock"
            label="Lock with a PIN"
            sub="Asked for after a few minutes away"
            value={pinOn ? "On" : "Off"}
          />
          <div className="es-srow">
            <span style={{ flex: 1, fontSize: 14.5 }}>
              Evening nudge
              <br />
              <span style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
                If nothing was logged that day
              </span>
            </span>
            <span style={{ fontSize: 13.5, color: "var(--ink-3)" }}>{nudgeOn ? "On" : "Off"}</span>
            <Switch on={nudgeOn} label="Evening nudge" onToggle={() => void toggleNudge()} disabled={nudgeBusy} />
          </div>
          {nudgeMsg && (
            <p role="alert" style={{ fontSize: 12, color: "var(--over)", margin: "0 0 10px" }}>
              {nudgeMsg}
            </p>
          )}
        </Group>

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
            <Row href="/settings/data#import" label="Bring entries in" value="From a CSV" />
          </div>
          {/* Out of the card on purpose. It was one mis-tap from Take a
              copy, in the same weight, with the same arrow. */}
          <div style={{ padding: "17px 5px 0" }}>
            <Link href="/settings/data#delete" style={{ fontSize: 13.5, color: "var(--over)", textDecoration: "none" }}>
              Delete everything
            </Link>
            <p style={{ fontSize: 11.5, color: "var(--ink-3)", margin: "4px 0 0" }}>
              {you.entries.toLocaleString()} entries and every setting you have chosen. There is no
              undo.
            </p>
          </div>
        </section>

        <Group label="Account" delay=".26s">
          {/* The card is the name-and-email row: a separate row repeating
              the name directly under it was the same thing said twice. */}
          <Link href="/settings/account" className="es-srow" style={{ gap: 13, padding: "13px 0 12px" }}>
            <PhotoMount src={user?.avatarUrl} size={60} />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="es-display" style={{ display: "block", fontSize: 19 }}>
                {user?.name ?? "Your account"}
              </span>
              <span
                style={{
                  display: "block",
                  fontSize: 12.5,
                  color: "var(--ink-3)",
                  marginTop: 3,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {user?.email ?? "Not signed in"}
              </span>
            </span>
            <span className="es-arr" aria-hidden="true">
              →
            </span>
          </Link>
          <Row href="/settings/security" label="Sign in & security" sub="Password, two-step, your devices" value="" />
        </Group>

        <footer className="es-fade" style={{ animationDelay: ".3s", padding: "0 4px", display: "flex", flexDirection: "column", gap: 11 }}>
          <Btn onClick={signOut} disabled={busy} style={{ width: "100%" }}>
            {busy ? "Signing out…" : "Sign out"}
          </Btn>
          <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
            <Link href="/privacy" style={{ fontSize: 11.5, color: "var(--ink-3)", textDecoration: "none" }}>
              Privacy
            </Link>
            <Link href="/terms" style={{ fontSize: 11.5, color: "var(--ink-3)", textDecoration: "none" }}>
              Terms
            </Link>
          </div>
        </footer>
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
