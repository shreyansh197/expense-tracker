"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { Mishap, mishapButton } from "@/components/paper/Mishap";
import { isLeavingForGood, isLocalWipeDone, subscribeWipeDone } from "@/lib/localWipe";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const leaving = isLeavingForGood();
  useEffect(() => {
    if (leaving) {
      // The account is being deleted: wait until this device has been cleared
      // before reloading, or the reload finds the old settings and PIN still
      // here. The timer is only a fallback if the wipe never reports back.
      const reload = () => window.location.replace("/");
      if (isLocalWipeDone()) {
        reload();
        return;
      }
      const off = subscribeWipeDone(reload);
      const t = setTimeout(() => window.location.replace("/"), 8000);
      return () => {
        off();
        clearTimeout(t);
      };
    }
    Sentry.captureException(error);
  }, [error, leaving]);

  if (leaving) {
    return (
      <div role="status" style={{ minHeight: "100dvh", display: "grid", placeItems: "center", fontSize: 15, color: "var(--ink-3)" }}>
        Deleting your account…
      </div>
    );
  }

  return (
    <Mishap
      kicker="SOMETHING BROKE"
      title="That didn't go through."
      actions={
        <>
          <button type="button" onClick={reset} style={mishapButton(true)}>
            Try again
          </button>
          <Link href="/" style={mishapButton(false)}>
            Go to Today
          </Link>
        </>
      }
    >
      Your entries are safe on this device. Try again, and if it keeps happening, reopen the app.
    </Mishap>
  );
}
