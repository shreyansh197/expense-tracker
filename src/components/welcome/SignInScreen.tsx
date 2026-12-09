"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import { useSettings } from "@/hooks/useSettings";
import { useCurrency } from "@/hooks/useCurrency";
import { Btn, Field, Said, Segmented } from "@/components/you/parts";
import { Stamp } from "@/components/paper/Stamp";
import { Odometer } from "./Odometer";
import { Folder, Envelope } from "./graphics";
import { DEMO, ON_TINT } from "./demo";
import { addMoney } from "@/lib/money";
import "@/components/paper/paper.css";

/** A budget answered before the account exists is stashed here, and written
 *  to settings once sign-in completes, so the question is never asked twice.
 *  AppShell reads and clears it. */
export const PENDING_BUDGET_KEY = "expenstream-pending-budget";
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
 * You see your own number before anything is asked of you: type a budget,
 * watch the daily figure roll out, try a log. Only then is sign-in offered,
 * to back it up. The budget you entered rides through sign-in in local
 * storage (so even Google's full-page redirect keeps it) and is applied the
 * moment you land, so you're never asked for it twice.
 *
 * The auth itself is unchanged: the same register / login / two-step calls,
 * the same Google route, the same reset email.
 */
export function SignInScreen() {
  const { login, loginWith2FA, register } = useAuth();
  const { settings } = useSettings();
  const { symbol } = useCurrency();
  const currency = settings.currency || "INR";

  const [step, setStep] = useState<Step>(() => (hasLaunched() ? "budget" : "launch"));
  const [sheetOpen, setSheetOpen] = useState(false);
  const [returning, setReturning] = useState(false);

  const [budget, setBudget] = useState("");
  const [spent, setSpent] = useState(0);

  const [tab, setTab] = useState<Tab>("up");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [challenge, setChallenge] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const daily = useMemo(() => dailyFromBudget(budget, spent), [budget, spent]);
  const month = useMemo(() => monthLabels(), []);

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

  const stashBudget = () => {
    try {
      if (daily.budget > 0) {
        localStorage.setItem(PENDING_BUDGET_KEY, JSON.stringify({ salary: daily.budget, currency }));
      } else {
        localStorage.removeItem(PENDING_BUDGET_KEY);
      }
    } catch {
      /* no storage: FirstBudget asks again after sign-in */
    }
  };

  const go = (s: Step) => {
    setError(null);
    setSent(false);
    setSheetOpen(false);
    setStep(s);
  };

  const openSheet = (asReturning: boolean) => {
    setReturning(asReturning);
    setTab(asReturning ? "in" : "up");
    stashBudget();
    setError(null);
    setSheetOpen(true);
  };

  const showNumber = () => {
    if (daily.budget <= 0) {
      setError("Type an amount first.");
      return;
    }
    setError(null);
    stashBudget();
    setStep("number");
  };

  const toGoogle = () => {
    stashBudget();
    setBusy(true);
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

  return (
    <div className="es-home" style={{ minHeight: "100dvh", display: "flex", flexDirection: "column" }}>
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
          <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)" }}>
            EXPENSTREAM
          </p>
        )}

        {step === "launch" && (
          <div key="launch" className="es-page-in" style={{ flex: 1, display: "grid", placeItems: "center" }}>
            <div style={{ textAlign: "center" }}>
              <Stamp kind="box" tilt={-3} delay={0.1} size={32} style={{ color: "var(--ink)" }}>
                ExpenStream
              </Stamp>
              <p
                className="es-mono"
                style={{ margin: "20px 0 0", fontSize: 11, letterSpacing: "2px", color: "var(--ink-3)", animation: "es-card-a 0.4s 0.5s both" }}
              >
                KNOW WHAT YOU CAN SPEND TODAY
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
              <Stamp
                kind="round"
                tilt={-9}
                delay={0.95}
                lead={month.short}
                size={13}
                style={{ position: "absolute", right: 14, top: 30, color: "var(--ink-3)" }}
              >
                {month.year}
              </Stamp>
              <p className="es-mono" style={{ margin: 0, fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
                NEW MONTH · {month.long}
              </p>
              <h1
                className="es-display"
                style={{ margin: "10px 0 0", maxWidth: 240, fontSize: 30, lineHeight: 1.05, letterSpacing: "-0.9px", fontWeight: 600 }}
              >
                What can you spend this month?
              </h1>
              <AmountFieldLite symbol={symbol} value={budget} onChange={setBudget} onEnter={showNumber} />
              <div
                className="es-mono"
                style={{ display: "flex", justifyContent: "space-between", gap: 12, marginTop: 16, paddingTop: 12, borderTop: "1px dashed var(--rule)", fontSize: 13 }}
              >
                <span style={{ color: "var(--ink-3)" }}>÷ {daily.left} DAYS LEFT</span>
                <span>= {symbol}{daily.perDay.toLocaleString("en-IN")} A DAY</span>
              </div>
            </div>
            <p style={{ margin: "14px 0 0", fontSize: 14.5, lineHeight: 1.45, color: "var(--ink-3)" }}>
              Rent and bills included. No account needed to start.
            </p>

            <div style={{ flex: 1, minHeight: 24 }} />
            {error && <Said tone="err">{error}</Said>}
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
          </div>
        )}

        {step === "number" && (
          <div key="number" className="es-page-in" style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <p className="es-mono" style={{ margin: "18px 0 0", fontSize: 11, letterSpacing: "1.4px", color: "var(--ink-3)" }}>
              YOUR NUMBER FOR TODAY
            </p>
            <div style={{ margin: "14px 0 0" }}>
              <Odometer value={daily.perDay} symbol={symbol} size={72} />
            </div>
            <span className="es-sr-only">
              {symbol}
              {daily.perDay.toLocaleString("en-IN")} to spend today
            </span>
            <p className="es-display" style={{ margin: "10px 0 0", fontSize: 20, letterSpacing: "-0.3px", fontWeight: 600 }}>
              is what you can spend today.
            </p>
            <p style={{ margin: "6px 0 0", fontSize: 14.5, lineHeight: 1.45, color: "var(--ink-3)" }}>
              Your budget, shared across the {daily.left} days left. Log something and watch it move.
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
                  style={{ flex: 1, height: 52, border: "none", borderRadius: 14, background: d.tint, color: ON_TINT, fontSize: 14, fontWeight: 600, cursor: "pointer" }}
                >
                  {d.label} {symbol}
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
            <div style={{ margin: "26px 0 2px" }}>
              <Envelope />
            </div>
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
            {tab === "up" && <Field label="Your name (optional)" value={name} onChange={setName} autoComplete="name" maxLength={60} />}
            <Field label="Email" type="email" inputMode="email" value={email} onChange={setEmail} autoComplete="email" autoFocus />
            <PasswordField value={password} onChange={setPassword} isNew={tab === "up"} />
            {error && <Said tone="err">{error}</Said>}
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
            <div style={{ flex: 1 }} />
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
          </form>
        )}
      </main>

      {sheetOpen && (
        <>
          <div className="es-scrim" onClick={() => setSheetOpen(false)} />
          <div className="es-sheet-panel" role="dialog" aria-modal="true" aria-label={returning ? "Sign in" : "Back up your month"}>
            <div style={{ display: "grid", placeItems: "center", padding: "10px 0 6px" }}>
              <Folder />
            </div>
            <h2 className="es-display" style={{ margin: 0, textAlign: "center", fontSize: 25, letterSpacing: "-0.7px", fontWeight: 600 }}>
              {returning ? "Welcome back" : "Keep your month safe"}
            </h2>
            <p style={{ margin: "6px 0 18px", textAlign: "center", fontSize: 14.5, lineHeight: 1.4, color: "var(--ink-3)" }}>
              {returning ? "Sign in and your entries come with you." : "Back up and sync. Nothing you've logged is lost."}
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
                onClick={() => setSheetOpen(false)}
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

function dailyFromBudget(value: string, spent: number) {
  const budget = Math.round((Number.parseFloat(value) || 0) * 100) / 100;
  const now = new Date();
  const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const left = Math.max(1, dim - now.getDate() + 1);
  return { budget, left, perDay: Math.max(0, Math.floor((budget - spent) / left)) };
}

function monthLabels() {
  const now = new Date();
  return {
    long: now.toLocaleString("en", { month: "long" }).toUpperCase(),
    short: now.toLocaleString("en", { month: "short" }).toUpperCase(),
    year: now.getFullYear(),
    dim: new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(),
    today: now.getDate(),
  };
}

/** The budget input, large on an ink rule — the figure is the point of the
 *  screen. Kept local so it can sit inside the receipt without the label row
 *  the shared AmountField draws. */
function AmountFieldLite({ symbol, value, onChange, onEnter }: { symbol: string; value: string; onChange: (v: string) => void; onEnter: () => void }) {
  const id = useId();
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 6, borderBottom: "2px solid var(--ink)", paddingBottom: 6, marginTop: 18 }}>
      <label htmlFor={id} className="es-display" style={{ fontSize: 34 }}>
        {symbol}
      </label>
      <input
        id={id}
        inputMode="numeric"
        value={value}
        autoFocus
        aria-label="Monthly budget"
        placeholder="40000"
        onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, "").slice(0, 8))}
        onKeyDown={(e) => {
          if (e.key === "Enter") onEnter();
        }}
        className="es-display es-bare"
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

function MonthRings({ dim, today }: { dim: number; today: number }) {
  return (
    <div
      aria-hidden="true"
      className="es-stagger"
      style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: "8px 0", justifyItems: "center", margin: "20px 0 0" }}
    >
      {Array.from({ length: dim }, (_, i) => {
        const d = i + 1;
        const past = d < today;
        const is = d === today;
        return (
          <span
            key={d}
            style={{
              width: 16,
              height: 16,
              boxSizing: "border-box",
              borderRadius: 8,
              background: past ? "var(--rule)" : "transparent",
              border: is ? "3px solid var(--ink)" : past ? "none" : "2px solid var(--rule)",
            }}
          />
        );
      })}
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
      <Link href="/terms" style={{ color: "inherit" }}>
        Terms
      </Link>{" "}
      and{" "}
      <Link href="/privacy" style={{ color: "inherit" }}>
        Privacy policy
      </Link>
      .
    </p>
  );
}
