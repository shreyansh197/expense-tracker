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
import { useYouLedger } from "./useYouLedger";
import "@/components/paper/paper.css";

/** Where everything that has not been redesigned yet still lives. */
const ADVANCED = "/settings/advanced";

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

  const nudgeOn = settings.notificationPrefs?.enabled ?? false;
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
          Settings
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
            href={ADVANCED}
            label="Recurring"
            value={you.recurringCount ? `${formatCurrency(you.recurringTotal)} a month` : "None yet"}
          />
          <Row href={ADVANCED} label="Currency" value={settings.currency} />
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
                    fontSize: 10,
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
            href={ADVANCED}
            label="Lock with a PIN"
            sub="Asked for after a few minutes away"
            value={pinOn ? "On" : "Off"}
          />
          <div className="es-srow">
            <span style={{ flex: 1, fontSize: 14.5 }}>
              Evening nudge
              <br />
              <span style={{ fontSize: 11.5, color: "var(--ink-3)" }}>
                If nothing was written down that day
              </span>
            </span>
            <span style={{ fontSize: 13.5, color: "var(--ink-3)" }}>{nudgeOn ? "On" : "Off"}</span>
            <Switch
              on={nudgeOn}
              label="Evening nudge"
              onToggle={() =>
                updateSettings({
                  notificationPrefs: { ...(settings.notificationPrefs ?? {}), enabled: !nudgeOn },
                })
              }
            />
          </div>
        </Group>

        <section className="es-fade" style={{ animationDelay: ".22s" }}>
          <p className="es-grp">Your data</p>
          <div className="es-set">
            <Row href={ADVANCED} label="Take a copy" value="CSV or JSON" />
            <Row href={ADVANCED} label="Bring entries in" value="From a file" />
          </div>
          {/* Out of the card on purpose. It was one mis-tap from Take a
              copy, in the same weight, with the same arrow. */}
          <div style={{ padding: "17px 5px 0" }}>
            <Link href={ADVANCED} style={{ fontSize: 13.5, color: "var(--over)", textDecoration: "none" }}>
              Delete everything
            </Link>
            <p style={{ fontSize: 11.5, color: "var(--ink-3)", margin: "4px 0 0" }}>
              {you.entries.toLocaleString()} entries and every setting you have chosen. There is no
              undo.
            </p>
          </div>
        </section>

        <Group label="Account" delay=".26s">
          <div style={{ display: "flex", alignItems: "center", gap: 13, padding: "13px 0 12px" }}>
            <div style={{ position: "relative", width: 60, height: 60, flex: "none" }}>
              {/* Corner mounts over blank paper, the way a photograph is
                  held into a ledger. Not a circle with an initial in it. */}
              <div style={{ width: 60, height: 60, borderRadius: 3, background: "var(--rule-2)" }} />
              {CORNERS.map((c) => (
                <span key={c.k} style={{ position: "absolute", width: 0, height: 0, borderStyle: "solid", ...c.s }} />
              ))}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <p className="es-display" style={{ fontSize: 19, margin: 0 }}>
                {user?.name ?? "Your account"}
              </p>
              <p
                style={{
                  fontSize: 12.5,
                  color: "var(--ink-3)",
                  margin: "3px 0 0",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {user?.email ?? "Not signed in"}
              </p>
            </div>
          </div>
          <Row href={ADVANCED} label="Name and email" value={user?.name ?? "—"} />
          <Row href={ADVANCED} label="Password" value="••••••••" />
          <Row href={ADVANCED} label="Two-step sign in" value="Manage" />
          <Row href={ADVANCED} label="Everything else" value="The old settings" />
        </Group>

        <footer className="es-fade" style={{ animationDelay: ".3s", padding: "0 4px", display: "flex", flexDirection: "column", gap: 11 }}>
          <button
            type="button"
            className="es-btn es-press es-mono"
            onClick={signOut}
            disabled={busy}
            style={{
              width: "100%",
              height: 46,
              borderRadius: 14,
              border: "1px solid var(--rule)",
              background: "none",
              fontSize: 10.5,
              letterSpacing: "1.5px",
              textTransform: "uppercase",
              color: "var(--ink-2)",
              opacity: busy ? 0.5 : 1,
            }}
          >
            {busy ? "Signing out…" : "Sign out"}
          </button>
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
        loggedToday={you.loggedToday}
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

const CORNERS = [
  { k: "tl", s: { top: 0, left: 0, borderWidth: "13px 13px 0 0", borderColor: "var(--rule) transparent transparent transparent" } },
  { k: "tr", s: { top: 0, right: 0, borderWidth: "0 13px 13px 0", borderColor: "transparent var(--rule) transparent transparent" } },
  { k: "bl", s: { bottom: 0, left: 0, borderWidth: "13px 0 0 13px", borderColor: "transparent transparent transparent var(--rule)" } },
  { k: "br", s: { bottom: 0, right: 0, borderWidth: "0 0 13px 13px", borderColor: "transparent transparent var(--rule) transparent" } },
] as const;

function Group({ label, delay, children }: { label: string; delay: string; children: React.ReactNode }) {
  return (
    <section className="es-fade" style={{ animationDelay: delay }}>
      <p className="es-grp">{label}</p>
      <div className="es-set">{children}</div>
    </section>
  );
}

function Row({
  href,
  label,
  sub,
  value,
  figure,
}: {
  href: string;
  label: string;
  sub?: string;
  value: string;
  figure?: boolean;
}) {
  return (
    <Link href={href} className="es-srow">
      <span style={{ flex: 1, fontSize: 14.5 }}>
        {label}
        {sub && (
          <>
            <br />
            <span style={{ fontSize: 11.5, color: "var(--ink-3)" }}>{sub}</span>
          </>
        )}
      </span>
      <span
        className={figure ? "es-mono" : undefined}
        style={{ fontSize: figure ? 14 : 13.5, color: figure ? "var(--ink)" : "var(--ink-3)" }}
      >
        {value}
      </span>
      {/* A chevron is an iOS idiom. This is the system's own label face. */}
      <span className="es-arr" aria-hidden="true">
        →
      </span>
    </Link>
  );
}

function Switch({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={onToggle}
      style={{
        width: 40,
        height: 23,
        borderRadius: 12,
        flex: "none",
        border: "none",
        padding: 0,
        position: "relative",
        cursor: "pointer",
        background: on ? "var(--ink)" : "var(--rule)",
        transition: "background .22s",
      }}
    >
      <span
        style={{
          position: "absolute",
          top: 3,
          left: on ? 20 : 3,
          width: 17,
          height: 17,
          borderRadius: 9,
          background: "var(--card)",
          transition: "left .22s cubic-bezier(.3,1.3,.5,1)",
        }}
      />
    </button>
  );
}
