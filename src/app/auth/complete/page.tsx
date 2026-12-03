"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setAuthState } from "@/lib/authClient";
import { switchSettingsUser } from "@/hooks/useSettings";
import { useAuth } from "@/components/providers/AuthProvider";

/**
 * /auth/complete
 * Landed on after Google OAuth callback. Exchanges the httpOnly temp
 * token cookie for full auth data, stores it in localStorage, then
 * redirects to the dashboard.
 */
export default function AuthCompletePage() {
  const router = useRouter();
  const called = useRef(false);
  const { loginWith2FA } = useAuth();
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (called.current) return;
    called.current = true;

    (async () => {
      try {
        const res = await fetch("/api/auth/google/exchange", { method: "POST", credentials: "include" });
        if (!res.ok) {
          router.replace("/?error=oauth_exchange");
          return;
        }
        const data = await res.json();
        if (data.requires2FA && typeof data.challengeToken === "string") {
          setChallengeToken(data.challengeToken);
          return;
        }
        setAuthState({
          user: data.user,
          tokens: {
            accessToken: data.accessToken,
          },
          workspaces: data.workspaces,
          activeWorkspaceId: data.activeWorkspaceId,
        });
        if (data.user?.id) {
          switchSettingsUser(data.user.id);
        }
        router.replace("/");
      } catch {
        router.replace("/?error=oauth_exchange");
      }
    })();
  }, [router]);

  if (challengeToken) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6" style={{ background: "var(--surface)" }}>
        <form className="w-full max-w-sm space-y-4" onSubmit={async (event) => {
          event.preventDefault();
          if (verifying) return;
          setVerifying(true);
          setError("");
          try {
            const result = await loginWith2FA(challengeToken, code.trim());
            if (result.error) setError(result.error);
            else router.replace("/");
          } catch {
            setError("Could not verify the code. Please try again.");
          } finally {
            setVerifying(false);
          }
        }}>
          <h1 className="text-xl font-semibold">Two-factor verification</h1>
          <label className="block" htmlFor="oauth-2fa-code">Authenticator or recovery code</label>
          <input id="oauth-2fa-code" autoComplete="one-time-code" required value={code}
            onChange={(event) => setCode(event.target.value)}
            className="w-full rounded-xl border p-3" />
          {error && <p role="alert" style={{ color: "var(--danger-text)" }}>{error}</p>}
          <button type="submit" disabled={verifying} className="w-full rounded-xl p-3"
            style={{ background: "var(--accent)", color: "var(--text-inverse)" }}>
            {verifying ? "Verifying…" : "Verify"}
          </button>
          <button type="button" className="w-full p-3" onClick={() => router.replace("/")}>Back to sign in</button>
        </form>
      </main>
    );
  }

  return (
    <div
      className="flex min-h-screen flex-col items-center justify-center gap-6"
      style={{ background: "var(--es-chalk, #FAF7F2)" }}
    >
      {/* ExpenStream wordmark */}
      <p
        className="font-display font-semibold tracking-tight text-2xl"
        style={{
          color: "var(--accent)",
          animation: "es-fade-in 0.4s ease forwards",
        }}
      >
        ExpenStream
      </p>

      {/* Three-dot ambient breath — Watcher signature */}
      <div className="flex items-center gap-2" aria-label="Signing you in" role="status">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="block rounded-full"
            style={{
              width: 7,
              height: 7,
              background: "var(--accent)",
              animation: `es-dot-pulse 1.6s ${i * 0.28}s ease-in-out infinite`,
            }}
          />
        ))}
      </div>

      {/* Tagline — delayed fade */}
      <p
        className="font-body-terrain text-sm"
        style={{
          color: "var(--text-muted)",
          animation: "es-fade-in 0.5s 0.8s ease both",
        }}
      >
        Getting your space ready.
      </p>

      <style>{`
        @keyframes es-fade-in {
          from { opacity: 0; transform: translateY(4px); }
          to   { opacity: 1; transform: translateY(0); }
        }
        @keyframes es-dot-pulse {
          0%, 100% { opacity: 0.3; transform: scale(0.85); }
          50%       { opacity: 0.8; transform: scale(1.15); }
        }
      `}</style>
    </div>
  );
}
