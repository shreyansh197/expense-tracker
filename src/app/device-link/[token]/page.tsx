"use client";

import { rememberReturn } from "@/lib/returnTo";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { NoticePage, noticeButton } from "@/components/paper/NoticePage";
import "@/components/paper/paper.css";
import { useAuth } from "@/components/providers/AuthProvider";
import { authFetch } from "@/lib/authClient";

export default function DeviceLinkPage() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const { isAuthenticated } = useAuth();

  const [error, setError] = useState("");
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  const handleAccept = async () => {
    if (!isAuthenticated) {
      // Sign in first, then come straight back here to accept.
      rememberReturn(`/device-link/${token}`);
      router.push("/");
      return;
    }

    setAccepting(true);
    const res = await authFetch(`/api/devices/accept/${token}`, {
      method: "POST",
    });

    if (!res.ok) {
      const data = await res.json();
      setError(data.error ?? "Failed to link device");
      setAccepting(false);
      return;
    }

    setAccepted(true);
    setTimeout(() => router.push("/"), 1500);
  };

  // Auto-accept if already authenticated
  useEffect(() => {
    if (isAuthenticated && !accepting && !accepted && !error) {
      handleAccept();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  if (error) {
    return (
      <NoticePage
        art="torn"
        kicker="LINK FAILED"
        title="This phone wasn't linked."
        actions={
          <button type="button" style={noticeButton(true)} onClick={() => router.push("/")}>
            Go to Today
          </button>
        }
      >
        {error.replace(/\.$/, "")}. The link may have expired — make a new one and open it on this phone.
      </NoticePage>
    );
  }

  if (accepted) {
    return (
      <NoticePage art="sealed" kicker="LINKED" title="This phone is linked." busy>
        Your book is on its way here. Taking you to Today.
      </NoticePage>
    );
  }

  return (
    <NoticePage
      art="link"
      kicker="LINK A PHONE"
      title="Add this phone to your account."
      busy={isAuthenticated}
      actions={
        !isAuthenticated ? (
          <button type="button" onClick={handleAccept} style={{ ...noticeButton(true), width: "100%" }}>
            Sign in to link
          </button>
        ) : undefined
      }
    >
      {isAuthenticated ? "Connecting it now." : "Sign in, and this phone will keep the same book as your other one."}
    </NoticePage>
  );
}
