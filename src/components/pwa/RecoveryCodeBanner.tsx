"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useAuth } from "@/components/providers/AuthProvider";
import { Art } from "@/components/paper/Art";
import "@/components/paper/paper.css";

const PENDING_KEY = "expenstream-recovery-codes-pending";

/**
 * After turning on two-step sign-in: one reminder, at the top, that the
 * recovery codes are the way back in if the phone with the authenticator
 * is lost. It goes away once you have been to Sign in & security, or once
 * you say you have saved them.
 */
export function RecoveryCodeBanner() {
  const { isAuthenticated } = useAuth();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!isAuthenticated) return;
    let pending = false;
    try {
      pending = localStorage.getItem(PENDING_KEY) === "true";
    } catch {
      /* no storage */
    }
    const id = requestAnimationFrame(() => setVisible(pending));
    return () => cancelAnimationFrame(id);
  }, [isAuthenticated]);

  function dismiss() {
    try {
      localStorage.removeItem(PENDING_KEY);
    } catch {
      /* ignore */
    }
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className="es-tokens">
      <div role="alert" aria-live="polite" className="es-bar" style={{ zIndex: 69 }}>
        <span className="es-bar-art">
          <Art name="key" size={34} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <p className="es-bar-title">Keep your recovery codes</p>
          <p className="es-bar-sub">They get you in if you lose your authenticator.</p>
        </div>
        <Link href="/settings/security" className="es-bar-btn" onClick={dismiss} style={{ textDecoration: "none" }}>
          See them
        </Link>
        <button
          type="button"
          className="es-bar-x"
          onClick={dismiss}
          aria-label="Dismiss recovery code reminder"
          title="I've saved my recovery codes"
        >
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
            <path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
          </svg>
        </button>
      </div>
    </div>
  );
}
