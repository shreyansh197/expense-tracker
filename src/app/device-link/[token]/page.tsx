"use client";

import { rememberReturn } from "@/lib/returnTo";
import { useState, useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { Smartphone, Loader2, CheckCircle2, XCircle, ArrowLeft } from "lucide-react";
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
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-sm card-terrain rounded-2xl p-6">
          <XCircle className="mx-auto h-10 w-10 mb-4" style={{ color: 'var(--danger)' }} />
          <h2 className="font-display font-semibold tracking-tight text-xl mb-2 text-center" style={{ color: 'var(--text-primary)' }}>
            Linking failed.
          </h2>
          <p className="text-sm mb-6" style={{ color: 'var(--text-secondary)' }}>
            {error}
          </p>
          <button
            onClick={() => router.push("/")}
            className="flex items-center gap-2 mx-auto text-sm text-data hover:underline"
          >
            <ArrowLeft className="h-4 w-4" />
            Go to Dashboard
          </button>
        </div>
      </div>
    );
  }

  if (accepted) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        <div className="w-full max-w-sm card-terrain rounded-2xl p-6 text-center">
          <CheckCircle2 className="mx-auto h-10 w-10 mb-4" style={{ color: 'var(--accent)' }} />
          <h2 className="font-display font-semibold tracking-tight text-xl mb-2" style={{ color: 'var(--text-primary)' }}>
            Device linked.
          </h2>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
            Redirecting to dashboard...
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <div className="w-full max-w-sm card-terrain rounded-2xl p-6 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full mx-auto mb-4" style={{ background: 'var(--es-chalk)', border: '1px solid var(--border)' }}>
          <Smartphone className="h-6 w-6" style={{ color: 'var(--accent)' }} />
        </div>
        <h2 className="font-display font-semibold tracking-tight text-2xl mb-2" style={{ color: 'var(--text-primary)' }}>
          Link this device.
        </h2>
        <p className="text-sm mb-6" style={{ color: 'var(--text-secondary)' }}>
          {isAuthenticated
            ? "Connecting this device to your workspace..."
            : "Sign in to link this device to your account."}
        </p>

        {!isAuthenticated && (
          <button
            onClick={handleAccept}
            className="w-full rounded-full py-3 text-base font-semibold text-on-accent transition-colors"
            style={{ background: 'var(--accent)' }}
          >
            Sign In to Link
          </button>
        )}

        {isAuthenticated && accepting && (
          <Loader2 className="mx-auto h-8 w-8 animate-spin text-data" />
        )}
      </div>
    </div>
  );
}
