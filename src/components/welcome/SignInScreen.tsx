"use client";

import { markPendingSignOut } from "@/lib/pendingSignOut";
import { SIGN_OUT_NOTE_KEY } from "@/lib/localWipe";
import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import { useSettings } from "@/hooks/useSettings";
import { Btn, Field, Said, Segmented } from "@/components/you/parts";
import { Stamp } from "@/components/paper/Stamp";
import { Odometer } from "./Odometer";
import { SUPPORTED_CURRENCIES } from "@/lib/utils";
import { Folder, Envelope } from "./graphics";
import { AuthArt, AuthBrand, type AuthStage } from "./AuthDesk";
import { useLayoutTier } from "@/hooks/useLayoutTier";
import { DEMO } from "./demo";
import { IncomeWorking } from "./IncomeWorking";
import { addMoney, typedAmount } from "@/lib/money";
import { MAX_ENTRY_AMOUNT } from "@/lib/entryLimits";
import { MonthRing, monthProgress } from "@/components/paper/MonthRing";
import { SPLASH_LANDED, splashHasLanded } from "@/components/app/LaunchSplash";
import { FIRST_QUESTION, INCOME_EXAMPLE, PENDING_BUDGET_KEY, SIGNED_IN_BEFORE_KEY, exampleIncome, startShare } from "@/lib/onboarding";
import "@/components/paper/paper.css";

/** What comes in each month, answered before the account exists, is stashed
 *  here (the same for email and for Google's full-page redirect) and written
 *  to settings once sign-in completes, so the question is asked once.
 *  AppShell reads and clears it. */
export { PENDING_BUDGET_KEY } from "@/lib/onboarding";
const LAUNCHED_KEY = "expenstream-launched";

type Step = "launch" | "budget" | "number" | "email" | "totp" | "forgot";
type Tab = "in" | "up";

// The URL is attacker-controllable, so only these fixed messages are shown.
const OAUTH_ERRORS: Record<string, string> = {
  google_not_configured: "Google sign-in isn't set up on this server yet. Use email for now.",
  google_denied: "Google sign-in was cancelled.",
  oauth_state_mismatch: "That sign-in expired. Try again.",
  oauth_no_code: "Google didn't finish signing you in. Try again.",
  oauth_token_exchange: "Couldn't finish signing in with Google. Try again.",
  oauth_user_info: "Couldn't read your Google profile. Try again.",
  oauth_email_unverified: "That Google address isn't verified, so it can't be used to sign in.",
  oauth_account_exists: "There's already an account with that email. Sign in with your password instead.",
  oauth_internal: "Something went wrong on our side. Try again in a moment.",
  oauth_exchange: "Couldn't finish signing in. Try again.",
};

function hasLaunched(): boolean {
  try {
    return localStorage.getItem(LAUNCHED_KEY) === "1";
  } catch {
    return true; // no storage: don't replay the splash
  }
}

/**
 * The front door, and the first minute of the app.
 *
 * The one question is asked here, once: "How much comes in each month?".
 * Type it and the daily figure rolls out straight away, as an even share of
 * the rest of the month, so you see your own number before the account is
 * made. It rides through sign-in in local storage (so even Google's
 * full-page redirect keeps it) and is applied the moment you land; first run
 * then only tells the story. A device that has had an account opens on
 * "Welcome back" instead, since that account already has its answer.
 *
 * The auth itself is unchanged: the same register / login / two-step calls,
 * the same Google route, the same reset email.
 */
export function SignInScreen() {
  const { login, loginWith2FA, register } = useAuth();
  const { settings } = useSettings();
  const currency = settings.currency || "INR";

  const [signedInBefore] = useState(hasSignedInBefore);
  const [step, setStep] = useState<Step>(() => (signedInBefore || hasLaunched() ? "budget" : "launch"));
  /** An iPad landscape: the brand on the left, the step on a receipt card. */
  const tier = useLayoutTier();
  const standing = tier === "desk" || tier === "wide";
  /** Any iPad: the room the step leaves over goes to its drawing. */
  const artful = tier !== "phone";
  const [sheetOpen, setSheetOpen] = useState(signedInBefore);
  const [returning, setReturning] = useState(signedInBefore);

  const [budget, setBudget] = useState("");
  /** The currency of the answer: the device's own until it is changed here. */
  const [cur, setCur] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  /** "Answer this later": nothing typed is kept, and first run asks once after sign-in. */
  const [skipped, setSkipped] = useState(false);
  const [spent, setSpent] = useState(0);
  /** Mid-month only, as first run asks it: what has gone out since the 1st. Blank is "not sure". */
  const [sinceFirst, setSinceFirst] = useState("");

  const [tab, setTab] = useState<Tab>(signedInBefore ? "in" : "up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  // After a sign-out that kept unsent changes on this device (see wipeForSignOut).
  const [error, setError] = useState<string | null>(null);
  const [note] = useState<string | null>(() => {
    try {
      const note = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(SIGN_OUT_NOTE_KEY);
      if (note) sessionStorage.removeItem(SIGN_OUT_NOTE_KEY);
      return note;
    } catch {
      return null;
    }
  });
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const cc = cur ?? currency;
  const meta = SUPPORTED_CURRENCIES.find((c) => c.code === cc) ?? SUPPORTED_CURRENCIES[0];
  const locale = meta.locale;
  const sym = meta.symbol;
  const month = useMemo(() => monthLabels(), []);
  // The even share of the month from today, as Today works it (days left,
  // today counted), so the number shown here is the one the person lands on.
  const asksSpent = month.today > 2;
  const sinceValue = Number.parseFloat(sinceFirst);
  const spentSoFar = asksSpent && Number.isFinite(sinceValue) && sinceValue >= 0 && sinceValue <= MAX_ENTRY_AMOUNT ? sinceValue : undefined;
  const daily = useMemo(() => dailyFromIncome(budget, spent, spentSoFar), [budget, spent, spentSoFar]);
  const example = exampleIncome(cc);
  const exampleDaily = useMemo(() => dailyFromIncome(String(example.value), 0), [example.value]);

  // The wordmark stamps on once per browser, then gets out of the way.
  useEffect(() => {
    if (step !== "launch") return;
    const id = setTimeout(() => {
      try {
        localStorage.setItem(LAUNCHED_KEY, "1");
      } catch {
        /* ignore */
      }
      setStep("budget");
    }, 1150);
    return () => clearTimeout(id);
  }, [step]);

  // A failed Google round trip comes back as ?error=…; say what happened
  // and take it out of the address bar. It also means they were mid sign-in,
  // so jump past the splash.
  useEffect(() => {
    const url = new URL(window.location.href);
    const key = url.searchParams.get("error");
    if (!key) return;
    setStep("budget");
    setError(OAUTH_ERRORS[key] ?? "Sign-in failed. Try again.");
    url.searchParams.delete("error");
    url.searchParams.delete("detail");
    window.history.replaceState({}, "", url.pathname + url.search);
  }, []);

  const stashBudget = (stash = !skipped) => {
    try {
      if (stash && daily.income > 0) {
        localStorage.setItem(PENDING_BUDGET_KEY, JSON.stringify({ salary: daily.income, currency: cc, ...(spentSoFar !== undefined ? { spentSoFar } : {}) }));
      } else {
        localStorage.removeItem(PENDING_BUDGET_KEY);
      }
    } catch {
      /* no storage: first run asks once after sign-in */
    }
  };

  const go = (s: Step) => {
    setError(null);
    setSent(false);
    setSheetOpen(false);
    setStep(s);
  };

  const openSheet = (asReturning: boolean, stash = true) => {
    setReturning(asReturning);
    setTab(asReturning ? "in" : "up");
    setSkipped(!stash);
    stashBudget(stash);
    setError(null);
    setSheetOpen(true);
  };

  const showNumber = () => {
    if (daily.income <= 0) {
      setError("Type what comes in first.");
      return;
    }
    setError(null);
    setSkipped(false);
    stashBudget(true);
    setStep("number");
  };

  const toGoogle = () => {
    stashBudget();
    setBusy(true);
    markPendingSignOut(false); // a new sign-in replaces the old cookie
    window.location.href = "/api/auth/google";
  };

  const submit = async () => {
    if (busy) return;
    if (!email.trim() || !password) return setError("Email and password, please.");
    if (tab === "up" && password.length < 8) return setError("Passwords need at least 8 characters.");
    setError(null);
    setBusy(true);
    stashBudget();
    try {
      if (tab === "up") {
        const r = await register(email.trim(), password, name.trim() || undefined);
        if (r.error) setError(r.error);
      } else {
        const r = await login(email.trim(), password);
        if (r.error) setError(r.error);
        else if (r.requires2FA && r.challengeToken) {
          setChallenge(r.challengeToken);
          setCode("");
          go("totp");
        }
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!challenge || code.trim().length < 6 || busy) return;
    setError(null);
    setBusy(true);
    try {
      const r = await loginWith2FA(challenge, code.trim());
      if (r.error) setError(r.error);
    } finally {
      setBusy(false);
    }
  };

  const sendReset = async () => {
    if (!email.trim()) return setError("Which email is the account on?");
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError((data as { error?: string }).error ?? "Something went wrong. Try again.");
      } else setSent(true);
    } catch {
      setError("No connection. Try again when you're online.");
    } finally {
      setBusy(false);
    }
  };

  const stage: AuthStage | null =
    step === "launch" ? null : step === "budget" && !sheetOpen ? "budget" : step === "number" && !sheetOpen ? "number" : "safe";

  return (
    // The launch beat is the mark alone, centred, the same on every screen;
    // the split starts with the first question.
    <div
      className={
        step === "launch" ? "es-home" : standing ? "es-home es-auth-split" : tier === "tablet" ? "es-home es-auth-stack" : "es-home"
      } style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
      {/* Landscape iPad: the brand on the left. Portrait: above the card. */}
      {tier !== "phone" && step !== "launch" && <AuthBrand stage={stage} />}
      <main
        style={{
          flex: 1,
          width: "100%",
          maxWidth: 440,
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          padding: "calc(28px + env(safe-area-inset-top, 0px)) 24px calc(22px + env(safe-area-inset-bottom, 0px))",
        }}
      >
        {step !== "launch" && (
          <p className="es-mono es-auth-hide-desk" style={{ margin: 0, fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)" }}>
            EXPENSTREAM
          </p>
        )}

        {step === "launch" && (
          <div key="launch" className="es-page-in" style={{ flex: 1, display: "grid", placeItems: "center" }}>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              {/* The mark: the month as a ring, drawn to today. The launch
                  splash's ring lands here when nobody is signed in. */}
              <MonthBadgeForSignIn />
              <p className="es-display" style={{ margin: "22px 0 0", fontSize: 34, lineHeight: 1 }}>
                ExpenStream
              </p>
              <p
                className="es-mono"
                style={{ margin: "14px 0 0", fontSize: 11, letterSpacing: "2.6px", color: "var(--ink-3)", animation: "es-card-a 0.4s 0.5s both" }}
              >
                SPEND BY THE DAY
              </p>
            </div>
          </div>
        )}

        {step === "budget" && (
          <div key="budget" className="es-page-in" style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <div
              className="es-receipt"
              style={{ position: "relative", marginTop: 18, padding: "22px 20px 18px", borderRadius: 16, background: "var(--card)", overflow: "hidden" }}
            >
              {/* Floated with a circular shape-outside, so the headline wraps around
                  the postmark at any width instead of running under it (it did on
                  ~390px phones). Decorative: the month is in the line above. */}
              <div aria-hidden="true" style={{ float: "right", margin: "6px -4px 0 0", shapeOutside: "circle(50%)", shapeMargin: 10 }}>
                <Stamp kind="round" tilt={-9} delay={0.95} lead={month.short} size={13} style={{ color: "var(--ink-3)" }}>
                  {month.year}
                </Stamp>
              </div>
              <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
                {month.long} · DAY {month.today} OF {month.dim}
              </p>
              <h1
                className="es-display"
                style={{ margin: "10px 0 0", maxWidth: 240, fontSize: 30, lineHeight: 1.05, letterSpacing: "-0.9px", fontWeight: 600 }}
              >
                {FIRST_QUESTION.question}
              </h1>
              <AmountFieldLite symbol={sym} value={budget} onChange={setBudget} onEnter={showNumber} placeholder={INCOME_EXAMPLE[cc] ?? INCOME_EXAMPLE.INR} />
              <IncomeWorking
                symbol={sym}
                locale={locale}
                monthName={month.name}
                typed={daily.income > 0 ? { rest: daily.budget, perDay: daily.perDay } : null}
                example={exampleDaily.perDay}
              />
              {asksSpent && daily.income > 0 && (
                <SpentSinceFirst symbol={sym} monthName={month.name} label={meta.label} value={sinceFirst} onChange={setSinceFirst} onEnter={showNumber} />
              )}
            </div>
            <p id="es-income-help" style={{ margin: "14px 0 0", fontSize: 14.5, lineHeight: 1.45, color: "var(--ink-3)" }}>
              {FIRST_QUESTION.body}
            </p>
            <div style={{ marginTop: 6 }}>
              <button
                type="button"
                className="es-btn"
                aria-expanded={picking}
                onClick={() => setPicking((p) => !p)}
                style={{ padding: "10px 0", fontSize: 14, color: "var(--ink-3)" }}
              >
                In {meta.label} · <span style={{ textDecoration: "underline", textUnderlineOffset: 3 }}>change</span>
              </button>
              {picking && (
                <div role="radiogroup" aria-label="Currency" style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
                  {SUPPORTED_CURRENCIES.map((c) => {
                    const on = c.code === cc;
                    return (
                      <button
                        key={c.code}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        className="es-btn es-press es-mono"
                        onClick={() => {
                          setCur(c.code);
                          setPicking(false);
                        }}
                        style={{ minHeight: 44, padding: "0 14px", borderRadius: 10, fontSize: 12, background: on ? "var(--ink)" : "var(--card)", color: on ? "var(--paper)" : "var(--ink-2)" }}
                      >
                        {c.symbol} {c.code}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <AuthArt
              kind="budget"
              example={daily.income <= 0}
              month={`${sym}${Number(daily.income > 0 ? daily.income : example.value).toLocaleString(locale)}`}
              rest={`${sym}${Math.round(daily.income > 0 ? daily.budget : exampleDaily.budget).toLocaleString(locale)}`}
              restLabel={`REST OF ${month.name.toUpperCase()}`}
              days={String(daily.income > 0 ? daily.left : exampleDaily.left)}
              perDay={`${sym}${(daily.income > 0 ? daily.perDay : exampleDaily.perDay).toLocaleString(locale)}`}
            />
            {error ? <Said tone="err">{error}</Said> : note && <Said tone="note">{note}</Said>}
            <Btn kind="ink" onClick={showNumber} style={{ marginTop: 10 }}>
              Show my number
            </Btn>
            <button
              type="button"
              className="es-btn"
              onClick={() => openSheet(true)}
              style={{ alignSelf: "center", marginTop: 8, padding: 10, fontSize: 14, color: "var(--ink-3)", textDecoration: "underline", textUnderlineOffset: 3 }}
            >
              I already have an account
            </button>
            <button
              type="button"
              className="es-btn"
              onClick={() => openSheet(false, false)}
              style={{ alignSelf: "center", padding: 10, fontSize: 14, color: "var(--ink-3)", textDecoration: "underline", textUnderlineOffset: 3 }}
            >
              Answer this later
            </button>
          </div>
        )}

        {step === "number" && (
          <div key="number" className="es-page-in" style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <Back
              onClick={() => {
                setSpent(0);
                go("budget");
              }}
            />
            <p className="es-mono" style={{ margin: "18px 0 0", fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
              YOUR NUMBER FOR TODAY
            </p>
            <div style={{ margin: "14px 0 0" }}>
              <Odometer value={daily.perDay} symbol={sym} size={72} locale={locale} />
            </div>
            <span className="es-sr-only">
              {sym}
              {daily.perDay.toLocaleString(locale)} a day, before EMI, SIP and rent
            </span>
            <p className="es-display" style={{ margin: "10px 0 0", fontSize: 20, letterSpacing: "-0.3px", fontWeight: 600 }}>
              a day, before EMI, SIP and rent.
            </p>
            <p style={{ margin: "6px 0 0", fontSize: 14.5, lineHeight: 1.45, color: "var(--ink-3)" }}>
              {sym}
              {daily.income.toLocaleString(locale)} a month, shared over the rest of {month.name}. Add your EMI, SIP and rent next and it comes down to what is really yours.
            </p>

            <MonthRings dim={month.dim} today={month.today} />

            <p className="es-mono" style={{ margin: "22px 0 10px", fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
              TRY IT — TAP WHAT YOU BOUGHT
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              {DEMO.map((d) => (
                <button
                  key={d.label}
                  type="button"
                  className="es-press"
                  onClick={() => setSpent((s) => addMoney(s, d.amount))}
                  style={{
                    flex: 1,
                    height: 52,
                    borderRadius: 14,
                    // Category colour as a tint and a dot, the way it appears in the
                    // app — a solid slab out-shouted the number above it.
                    border: `1.5px solid color-mix(in srgb, ${d.tint} 55%, transparent)`,
                    background: `color-mix(in srgb, ${d.tint} 16%, var(--card))`,
                    color: "var(--ink)",
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 7,
                  }}
                >
                  <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 4, background: d.tint, flex: "none" }} />
                  {d.label} {sym}
                  {d.amount}
                </button>
              ))}
            </div>
            {spent > 0 && <Said tone="ok">Logged. Your number moved to cover it.</Said>}

            <div style={{ flex: 1, minHeight: 20 }} />
            <Btn kind="ink" onClick={() => openSheet(false)}>
              Start my month
            </Btn>
          </div>
        )}

        {step === "email" && (
          <form
            key="email"
            className="es-page-in"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            style={{ flex: 1, display: "flex", flexDirection: "column" }}
          >
            <Back onClick={() => go("budget")} />
            {!artful && (
              <div style={{ margin: "26px 0 2px" }}>
                <Envelope />
              </div>
            )}
            <h1 className="es-display" style={{ margin: "14px 0 14px", fontSize: 30, letterSpacing: "-0.9px", fontWeight: 600 }}>
              {tab === "up" ? "Make an account" : "Welcome back"}
            </h1>
            <Segmented<Tab>
              label="New or returning"
              options={[
                { value: "up", label: "NEW HERE" },
                { value: "in", label: "I HAVE ONE" },
              ]}
              value={tab}
              onPick={(t) => {
                setTab(t);
                setError(null);
              }}
            />
            <Field label="Email" type="email" inputMode="email" value={email} onChange={setEmail} autoComplete="email" autoFocus />
            <PasswordField value={password} onChange={setPassword} isNew={tab === "up"} />
            {/* Optional, so it comes last: nothing optional stands between someone and the account. */}
            {tab === "up" && <Field label="Your name (optional)" value={name} onChange={setName} autoComplete="name" maxLength={60} />}
            {error ? <Said tone="err">{error}</Said> : note && <Said tone="note">{note}</Said>}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 20 }}>
              <Btn kind="ink" type="submit" disabled={busy}>
                {busy ? "One moment…" : tab === "up" ? "Make my account" : "Sign in"}
              </Btn>
              {tab === "in" && (
                <button
                  type="button"
                  className="es-btn"
                  onClick={() => go("forgot")}
                  style={{ alignSelf: "center", padding: 10, fontSize: 13.5, color: "var(--ink-3)", textDecoration: "underline", textUnderlineOffset: 3 }}
                >
                  Forgot the password?
                </button>
              )}
            </div>
            {artful ? <AuthArt kind="email" /> : <div style={{ flex: 1 }} />}
            <Legal />
          </form>
        )}

        {step === "totp" && (
          <form
            key="totp"
            className="es-page-in"
            onSubmit={(e) => {
              e.preventDefault();
              void verify();
            }}
            style={artful ? { flex: 1, display: "flex", flexDirection: "column" } : undefined}
          >
            <Back onClick={() => go("email")} />
            <h1 className="es-display" style={{ margin: "22px 0 6px", fontSize: 30, letterSpacing: "-0.9px", fontWeight: 600 }}>
              One more step
            </h1>
            <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45, color: "var(--ink-3)" }}>
              Type the 6-digit code from your authenticator app, or one of your recovery codes.
            </p>
            <Field label="Code" value={code} onChange={setCode} inputMode="text" autoComplete="one-time-code" maxLength={20} mono autoFocus />
            {error && <Said tone="err">{error}</Said>}
            <div style={{ marginTop: 20 }}>
              <Btn kind="ink" type="submit" disabled={busy || code.trim().length < 6} style={{ width: "100%" }}>
                {busy ? "Checking…" : "Sign in"}
              </Btn>
            </div>
            {artful && <AuthArt kind="totp" />}
          </form>
        )}

        {step === "forgot" && (
          <form
            key="forgot"
            className="es-page-in"
            onSubmit={(e) => {
              e.preventDefault();
              void sendReset();
            }}
            style={artful ? { flex: 1, display: "flex", flexDirection: "column" } : undefined}
          >
            <Back onClick={() => go("email")} />
            <h1 className="es-display" style={{ margin: "22px 0 6px", fontSize: 30, letterSpacing: "-0.9px", fontWeight: 600 }}>
              Reset the password
            </h1>
            <p style={{ margin: 0, fontSize: 14.5, lineHeight: 1.45, color: "var(--ink-3)" }}>We&apos;ll email a link to set a new one.</p>
            <Field label="Email" type="email" inputMode="email" value={email} onChange={setEmail} autoComplete="email" autoFocus />
            {error && <Said tone="err">{error}</Said>}
            {sent ? (
              <Said tone="ok">If there&apos;s an account on {email.trim()}, the link is on its way.</Said>
            ) : (
              <div style={{ marginTop: 20 }}>
                <Btn kind="ink" type="submit" disabled={busy} style={{ width: "100%" }}>
                  {busy ? "Sending…" : "Send the link"}
                </Btn>
              </div>
            )}
            {artful && <AuthArt kind="forgot" />}
          </form>
        )}
      </main>

      {sheetOpen && (
        <>
          <div className="es-scrim" onClick={() => setSheetOpen(false)} />
          <div className="es-sheet-panel" role="dialog" aria-modal="true" aria-label={returning ? "Sign in" : skipped ? "Make an account" : "Keep your month safe"}>
            <div style={{ display: "grid", placeItems: "center", padding: "10px 0 6px" }}>
              <Folder />
            </div>
            <h2 className="es-display" style={{ margin: 0, textAlign: "center", fontSize: 25, letterSpacing: "-0.7px", fontWeight: 600 }}>
              {returning ? "Welcome back" : skipped ? "Make an account" : "Keep your month safe"}
            </h2>
            <p style={{ margin: "6px 0 18px", textAlign: "center", fontSize: 14.5, lineHeight: 1.4, color: "var(--ink-3)" }}>
              {returning ? "Sign in and your entries come with you." : skipped ? "Then we will ask what comes in each month, once you are in." : "Make an account to keep your number and everything you log."}
            </p>
            {error && <Said tone="err">{error}</Said>}
            <div className="es-stagger" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <Btn kind="ink" onClick={toGoogle} disabled={busy}>
                Continue with Google
              </Btn>
              <Btn
                onClick={() => {
                  setSheetOpen(false);
                  go("email");
                }}
              >
                Continue with email
              </Btn>
              <button
                type="button"
                className="es-btn"
                onClick={() => {
                  setSheetOpen(false);
                  // A device that has had an account: "Not now" shows the question.
                  setReturning(false);
                }}
                style={{ alignSelf: "center", padding: 10, fontSize: 13.5, color: "var(--ink-3)" }}
              >
                Not now
              </button>
            </div>
            <Legal />
          </div>
        </>
      )}
    </div>
  );
}

function hasSignedInBefore(): boolean {
  try {
    return localStorage.getItem(SIGNED_IN_BEFORE_KEY) === "1";
  } catch {
    return false;
  }
}

/** What the typed income makes: the rest of the month, and a day's share of it (less the demo taps). */
function dailyFromIncome(value: string, spent: number, spentSoFar?: number) {
  const income = Math.round((Number.parseFloat(value) || 0) * 100) / 100;
  const s = startShare({ income, rules: [], now: new Date(), spentSoFar });
  const left = Math.max(1, s.daysLeft);
  return { income, budget: s.budget, left, perDay: Math.max(0, Math.floor((s.budget - spent) / left)) };
}

function monthLabels() {
  const now = new Date();
  return {
    long: now.toLocaleString("en", { month: "long" }).toUpperCase(),
    name: now.toLocaleString("en", { month: "long" }),
    short: now.toLocaleString("en", { month: "short" }).toUpperCase(),
    year: now.getFullYear(),
    dim: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
    today: now.getDate(),
  };
}

/** First run's "since the 1st" question, on the receipt under the income: same
 *  words, "Not sure" when blank. Optional; the answer replaces the even-share
 *  guess for the days before today. */
function SpentSinceFirst({
  symbol,
  monthName,
  label,
  value,
  onChange,
  onEnter,
}: {
  symbol: string;
  monthName: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  onEnter: () => void;
}) {
  return (
    <label htmlFor="es-si-spent" style={{ display: "block", marginTop: 14 }}>
      <span className="es-mono" style={{ display: "block", fontSize: 11, letterSpacing: "1.2px", lineHeight: 1.4, color: "var(--ink-3)" }}>
        SINCE THE 1ST OF {monthName.toUpperCase()}, ABOUT HOW MUCH HAS GONE OUT?
      </span>
      <span className="es-field-line" style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
        <span aria-hidden="true" style={{ fontSize: 16, color: "var(--ink-3)" }}>
          {symbol}
        </span>
        <input
          id="es-si-spent"
          inputMode="decimal"
          enterKeyHint="done"
          value={value}
          placeholder="Not sure"
          onChange={(e) => onChange(typedAmount(e.target.value, 8))}
          onKeyDown={(e) => {
            if (e.key === "Enter") onEnter();
          }}
          aria-label={`Spent so far this month, in ${label}. Leave empty if you are not sure.`}
          className="es-bare"
          style={{ flex: 1, minWidth: 0, padding: "9px 0 8px", fontSize: 16 }}
        />
      </span>
    </label>
  );
}

/** The budget input, large on an ink rule — the figure is the point of the
 *  screen. Kept local so it can sit inside the receipt without the label row
 *  the shared AmountField draws. */
function AmountFieldLite({
  symbol,
  value,
  onChange,
  onEnter,
  placeholder,
}: {
  symbol: string;
  value: string;
  onChange: (v: string) => void;
  onEnter: () => void;
  placeholder: string;
}) {
  const id = useId();
  return (
    <div style={{ clear: "both", display: "flex", alignItems: "baseline", gap: 6, borderBottom: "2px solid var(--ink)", paddingBottom: 6, marginTop: 18 }}>
      <label htmlFor={id} className="es-display" style={{ fontSize: 34 }}>
        {symbol}
      </label>
      <input
        id={id}
        inputMode="decimal"
        value={value}
        autoFocus
        aria-label={FIRST_QUESTION.aria}
        placeholder={placeholder}
        onChange={(e) => onChange(typedAmount(e.target.value, 8))}
        onKeyDown={(e) => {
          if (e.key === "Enter") onEnter();
        }}
        className="es-display es-bare es-fs-44"
        style={{ flex: 1, minWidth: 0, fontSize: 44, letterSpacing: "-1.4px" }}
      />
    </div>
  );
}

function PasswordField({ value, onChange, isNew }: { value: string; onChange: (v: string) => void; isNew: boolean }) {
  const id = useId();
  const [show, setShow] = useState(false);
  const score = strength(value);
  return (
    <label style={{ display: "block", marginTop: 14 }} htmlFor={id}>
      <span className="es-grp" style={{ display: "block", margin: 0 }}>
        {isNew ? "Password (8 or more characters)" : "Password"}
      </span>
      <span className="es-field-line" style={{ display: "flex", alignItems: "center" }}>
        <input
          id={id}
          type={show ? "text" : "password"}
          value={value}
          autoComplete={isNew ? "new-password" : "current-password"}
          onChange={(e) => onChange(e.target.value)}
          className="es-bare"
          style={{ flex: 1, minWidth: 0, padding: "9px 0 8px", fontSize: 16 }}
        />
        <button
          type="button"
          className="es-btn es-mono"
          onClick={() => setShow((s) => !s)}
          aria-label={show ? "Hide password" : "Show password"}
          style={{ padding: "0 2px 0 12px", fontSize: 11, letterSpacing: "1px", color: "var(--ink-3)" }}
        >
          {show ? "HIDE" : "SHOW"}
        </button>
      </span>
      {isNew && value.length > 0 && (
        <span style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 10 }}>
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              style={{
                flex: 1,
                height: 5,
                borderRadius: 3,
                background: i < score ? (score < 2 ? "var(--over)" : "var(--ok)") : "var(--rule)",
                transition: "background .25s",
              }}
            />
          ))}
          <span className="es-mono" style={{ width: 88, textAlign: "right", fontSize: 11, letterSpacing: "0.6px", color: "var(--ink-3)" }}>
            {["TOO SHORT", "WEAK", "OK", "GOOD", "STRONG"][score]}
          </span>
        </span>
      )}
    </label>
  );
}

function strength(pw: string): number {
  if (pw.length < 8) return pw.length ? 1 : 0;
  return Math.min(4, 2 + (/[^a-zA-Z]/.test(pw) ? 1 : 0) + (pw.length >= 12 ? 1 : 0));
}

/** One mark per day of the month. Gone days are small filled dots, today is a
 *  bold ring, days still to come are open rings: told apart by shape, drawn in
 *  --edge so each clears 3:1 against the page in both themes (the old --rule
 *  was ~1.4:1 and all but vanished in dark). The key says what they mean. */
function MonthRings({ dim, today }: { dim: number; today: number }) {
  const gone = today - 1;
  const toGo = dim - today;
  const mark = (kind: "gone" | "today" | "togo", size = 16) => (
    <span
      style={{
        width: size,
        height: size,
        boxSizing: "border-box",
        borderRadius: size / 2,
        display: "grid",
        placeItems: "center",
        border: kind === "today" ? "3px solid var(--ink)" : kind === "togo" ? "2px solid var(--edge)" : "none",
        flex: "none",
      }}
    >
      {kind === "gone" && <span style={{ width: size / 2, height: size / 2, borderRadius: size / 4, background: "var(--edge)" }} />}
    </span>
  );
  return (
    <div style={{ margin: "20px 0 0" }}>
      <div
        aria-hidden="true"
        className="es-stagger"
        style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "8px 0", justifyItems: "center" }}
      >
        {Array.from({ length: dim }, (_, i) => {
          const d = i + 1;
          return <span key={d}>{mark(d < today ? "gone" : d === today ? "today" : "togo")}</span>;
        })}
      </div>
      <p
        className="es-mono"
        style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 14px", margin: "14px 0 0", fontSize: 11, letterSpacing: "0.6px", color: "var(--ink-3)" }}
      >
        {gone > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {mark("gone", 12)}
            {gone} {gone === 1 ? "DAY" : "DAYS"} GONE
            {/* The gap is visual only; without this a screen reader runs the parts together. */}
            <span className="es-sr-only">, </span>
          </span>
        )}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {mark("today", 12)}
          TODAY
          {toGo > 0 && <span className="es-sr-only">, </span>}
        </span>
        {toGo > 0 && (
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {mark("togo", 12)}
            {toGo} TO GO
          </span>
        )}
      </p>
    </div>
  );
}

function Back({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="es-btn es-press"
      aria-label="Back"
      style={{ marginTop: 18, width: 44, height: 44, borderRadius: 12, background: "var(--card)", display: "grid", placeItems: "center", fontSize: 18 }}
    >
      ‹
    </button>
  );
}

function Legal() {
  return (
    <p style={{ margin: "16px 0 0", textAlign: "center", fontSize: 12, color: "var(--ink-3)" }}>
      By continuing you agree to the{" "}
      <Link href="/terms" style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>
        Terms
      </Link>{" "}
      and{" "}
      <Link href="/privacy" style={{ color: "inherit", textDecoration: "underline", textUnderlineOffset: 2 }}>
        Privacy policy
      </Link>
      .
    </p>
  );
}

/** The ring on the sign-in screen: today's month, hidden until the splash lands on it. */
function MonthBadgeForSignIn() {
  const [shown, setShown] = useState(() => splashHasLanded());
  useEffect(() => {
    if (shown) return;
    const on = () => setShown(true);
    window.addEventListener(SPLASH_LANDED, on);
    return () => window.removeEventListener(SPLASH_LANDED, on);
  }, [shown]);
  const { p, day, days } = monthProgress();
  return (
    <span className="es-month-badge" data-es-mark-target="" data-shown={shown ? "" : undefined} style={{ display: "block" }}>
      <MonthRing p={p} size={96} label={`ExpenStream. Day ${day} of ${days}.`} />
    </span>
  );
}
