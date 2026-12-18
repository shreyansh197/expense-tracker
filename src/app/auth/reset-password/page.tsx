"use client";

import { useEffect, useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { NoticePage, noticeButton } from "@/components/paper/NoticePage";
import { PaperLoading } from "@/components/paper/PaperLoading";
import { Btn, Field, Said } from "@/components/you/parts";
import "@/components/paper/paper.css";

/**
 * Reached from the reset email. A key draws itself in and turns; two
 * fields; one button. The rule (eight characters) is said once, up front,
 * not discovered by failing it — and the two fields are checked for a match
 * as you type, so the button only asks when the form can succeed.
 */
function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Read once. The address bar loses the token right after (below), and
  // searchParams follows the address bar, so it must not be read again.
  const [token] = useState(() => searchParams.get("token") ?? "");

  // Keep the token out of the address bar, history, screenshots and any
  // URL a monitoring tool records. The form keeps its copy in state.
  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [token]);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);

  const longEnough = password.length >= 8;
  const matches = confirmPassword.length > 0 && password === confirmPassword;

  const handleSubmit = async () => {
    if (loading) return;
    if (!token) {
      setError("This link is missing its code. Ask for a new reset email.");
      return;
    }
    if (!longEnough) {
      setError("Use at least 8 characters.");
      return;
    }
    if (!matches) {
      setError("The two passwords don't match yet.");
      return;
    }
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword: password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "That didn't go through. Try again.");
        return;
      }
      setSuccess(true);
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  if (!token) {
    return (
      <NoticePage
        art="torn"
        kicker="LINK INCOMPLETE"
        title="This link has lost its code."
        actions={
          <button type="button" style={noticeButton(true)} onClick={() => router.replace("/")}>
            Back to sign in
          </button>
        }
      >
        Open the newest reset email and tap the link again, or ask for a fresh one from the sign-in screen.
      </NoticePage>
    );
  }

  if (success) {
    return (
      <NoticePage
        art="sealed"
        kicker="PASSWORD CHANGED"
        title="You're all set."
        actions={
          <button type="button" style={noticeButton(true)} onClick={() => router.replace("/")}>
            Sign in
          </button>
        }
      >
        Sign in with your new password. Any other phones signed in to this account were signed out.
      </NoticePage>
    );
  }

  return (
    <NoticePage art="key" kicker="RESET PASSWORD" title="Choose a new password.">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSubmit();
        }}
        style={{ textAlign: "left", marginTop: -6 }}
      >
        <Field
          label="New password"
          type={show ? "text" : "password"}
          value={password}
          onChange={(v) => {
            setPassword(v);
            setError("");
          }}
          autoComplete="new-password"
          autoFocus
        />
        <Field
          label="Same again"
          type={show ? "text" : "password"}
          value={confirmPassword}
          onChange={(v) => {
            setConfirmPassword(v);
            setError("");
          }}
          autoComplete="new-password"
          onEnter={() => void handleSubmit()}
        />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 10, gap: 10 }}>
          <span style={{ fontSize: 12.5, color: longEnough && matches ? "var(--ok)" : "var(--ink-3)", transition: "color .2s" }}>
            {!longEnough ? `${Math.max(0, 8 - password.length)} more character${8 - password.length === 1 ? "" : "s"}` : matches ? "Ready" : "At least 8 characters ✓"}
          </span>
          <button
            type="button"
            className="es-btn"
            onClick={() => setShow((v) => !v)}
            style={{ fontSize: 12.5, fontWeight: 600, color: "var(--ink-2)", minHeight: 44, padding: "0 4px" }}
            aria-pressed={show}
          >
            {show ? "Hide" : "Show"}
          </button>
        </div>
        {error && <Said tone="err">{error}</Said>}
        <Btn kind="ink" type="submit" disabled={loading} style={{ width: "100%", marginTop: 18, height: 50, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
          {loading && <span className="es-spin" aria-hidden="true" />}
          {loading ? "Saving" : "Save new password"}
        </Btn>
        <p style={{ textAlign: "center", fontSize: 13, color: "var(--ink-3)", margin: "16px 0 0" }}>
          Remembered it?{" "}
          <button type="button" className="es-btn" onClick={() => router.replace("/")} style={{ fontSize: 13, fontWeight: 650, color: "var(--ink)", textDecoration: "underline", textUnderlineOffset: 3, minHeight: 44 }}>
            Sign in
          </button>
        </p>
      </form>
    </NoticePage>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<PaperLoading label="Opening your reset link" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
