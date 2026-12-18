"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";

/** Last resort: an error in the root layout itself. Plain markup, no app providers. */
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", padding: 24 }}>
        <main style={{ maxWidth: 420, margin: "20vh auto 0" }}>
          <h1 style={{ fontSize: 22, margin: "0 0 8px" }}>Something went wrong</h1>
          <p style={{ fontSize: 15, lineHeight: 1.45, margin: "0 0 16px" }}>
            Your entries are safe on this device. Reload to try again.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ fontSize: 15, padding: "10px 16px", borderRadius: 10, border: "1px solid currentColor", background: "transparent", color: "inherit" }}
          >
            Reload
          </button>
        </main>
      </body>
    </html>
  );
}
