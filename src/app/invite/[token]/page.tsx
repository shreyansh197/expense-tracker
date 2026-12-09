"use client";

import { rememberReturn } from "@/lib/returnTo";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { NoticePage, noticeButton } from "@/components/paper/NoticePage";
import "@/components/paper/paper.css";
import { useAuth } from "@/components/providers/AuthProvider";
import { authFetch } from "@/lib/authClient";

export default function InvitePage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { isAuthenticated } = useAuth();

  const [preview, setPreview] = useState<{
    workspaceName: string;
    role: string;
    invitedBy: string;
    expiresAt: string;
  } | null>(null);
  const [error, setError] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    async function loadPreview() {
      const res = await fetch(`/api/invites/${token}`);
      if (!res.ok) {
        const data = await res.json();
        setError(data.error ?? "Invalid invite link");
        return;
      }
      setPreview(await res.json());
    }
    loadPreview();
  }, [token]);

  const handleAccept = async () => {
    if (!isAuthenticated) {
      // Sign in first, then come straight back here to accept.
      rememberReturn(`/invite/${token}`);
      router.push("/");
      return;
    }

    setAccepting(true);
    const res = await authFetch(`/api/invites/${token}/accept`, {
      method: "POST",
    });

    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "Failed to accept invite");
      setAccepting(false);
      return;
    }

    setAccepted(true);
    setTimeout(() => router.push("/"), 1500);
  };

  // ── Error state ────────────────────────────────────────────
  if (error) {
    return (
      <NoticePage
        art="torn"
        kicker="INVITE UNAVAILABLE"
        title="This invite can't be used."
        actions={
          <button type="button" style={noticeButton(true)} onClick={() => router.push("/")}>
            Go to Today
          </button>
        }
      >
        {error.replace(/\.$/, "")}. Ask whoever sent it for a new link — invites expire after a while.
      </NoticePage>
    );
  }

  // ── Loading state ──────────────────────────────────────────
  if (!preview) {
    return (
      <NoticePage art="printer" kicker="OPENING INVITE" title="One moment." busy>
        Checking the link.
      </NoticePage>
    );
  }

  // ── Success state ──────────────────────────────────────────
  if (accepted) {
    return (
      <NoticePage art="sealed" kicker="JOINED" title={`You're in ${preview.workspaceName}.`} busy>
        Taking you there now.
      </NoticePage>
    );
  }

  // ── Preview state ──────────────────────────────────────────
  return (
    <NoticePage
      art="envelope"
      kicker="AN INVITATION"
      title={`Join ${preview.workspaceName}`}
      actions={
        <button
          type="button"
          onClick={handleAccept}
          disabled={accepting}
          style={{ ...noticeButton(true), width: "100%", opacity: accepting ? 0.6 : 1 }}
        >
          {accepting && <span className="es-spin" aria-hidden="true" />}
          {isAuthenticated ? (accepting ? "Joining" : "Accept invite") : "Sign in to accept"}
        </button>
      }
    >
      {preview.invitedBy} invited you. You&apos;ll join as {preview.role.toLowerCase()}, and see the same book they do.
    </NoticePage>
  );
}
