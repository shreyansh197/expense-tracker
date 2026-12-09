"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { setAuthState } from "@/lib/authClient";
import { switchSettingsUser } from "@/hooks/useSettings";
import { useAuth } from "@/components/providers/AuthProvider";
import { NoticePage } from "@/components/paper/NoticePage";
import { Btn, Field, Said } from "@/components/you/parts";
import "@/components/paper/paper.css";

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
    const submit = async () => {
      if (verifying) return;
      setVerifying(true);
      setError("");
      try {
        const result = await loginWith2FA(challengeToken, code.trim());
        if (result.error) setError(result.error);
        else router.replace("/");
      } catch {
        setError("Couldn't check that code. Try again.");
      } finally {
        setVerifying(false);
      }
    };
    return (
      <NoticePage art="key" kicker="TWO-STEP SIGN-IN" title="One more step.">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
          style={{ textAlign: "left", marginTop: -6 }}
        >
          <p style={{ margin: 0, textAlign: "center" }}>Enter the 6-digit code from your authenticator, or a recovery code.</p>
          <Field
            label="Authenticator or recovery code"
            value={code}
            onChange={(v) => {
              setCode(v);
              setError("");
            }}
            autoComplete="one-time-code"
            inputMode="text"
            mono
            autoFocus
            onEnter={() => void submit()}
          />
          {error && <Said tone="err">{error}</Said>}
          <Btn kind="ink" type="submit" disabled={verifying || !code.trim()} style={{ width: "100%", marginTop: 18, height: 50, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
            {verifying && <span className="es-spin" aria-hidden="true" />}
            {verifying ? "Checking" : "Continue"}
          </Btn>
          <Btn onClick={() => router.replace("/")} style={{ width: "100%", marginTop: 8, height: 46 }}>
            Back to sign in
          </Btn>
        </form>
      </NoticePage>
    );
  }

  return (
    <NoticePage art="printer" kicker="SIGNING IN" title="Getting your book ready." busy>
      Your entries and settings are on their way to this phone.
    </NoticePage>
  );
}
