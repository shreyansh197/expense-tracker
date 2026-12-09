"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { Mishap, mishapButton } from "@/components/paper/Mishap";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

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
