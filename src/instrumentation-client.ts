import * as Sentry from "@sentry/nextjs";
import { scrubBreadcrumb, scrubEvent, scrubTransaction } from "@/lib/sentryScrub";

// The public landing page (src/app/site; the root layout marks it with
// data-surface="site") is plain text with no app on it: errors are still
// reported, but nothing is replayed or traced there.
const onLanding = typeof document !== "undefined" && document.documentElement.dataset.surface === "site";

// Next 16 (Turbopack) loads this file in the browser; the old
// sentry.client.config.ts is ignored by it.
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  environment: process.env.NODE_ENV,

  // No cookies, headers, bodies, query strings or auto-detected user info.
  // (This SDK version replaced `sendDefaultPii` with `dataCollection`.)
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    stackFrameVariables: false,
    databaseQueryData: false,
  },
  beforeSend: (event) => scrubEvent(event),
  beforeSendTransaction: (event) => scrubTransaction(event),
  beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),

  // Capture 10% of transactions for performance monitoring
  tracesSampleRate: 0.1,

  // Capture 100% of errors
  replaysOnErrorSampleRate: 1.0,
  // No replays of ordinary sessions (each one costs a server call on the free plan
  // and the privacy policy only promises error replays).
  replaysSessionSampleRate: 0,

  integrations: onLanding
    ? []
    : [
        // Replays are of a money app: mask every piece of text and input.
        Sentry.replayIntegration({ maskAllText: true, maskAllInputs: true, blockAllMedia: true }),
        Sentry.browserTracingIntegration(),
      ],
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
