import * as Sentry from "@sentry/nextjs";
import { scrubEvent, scrubTransaction } from "./src/lib/sentryScrub";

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

  tracesSampleRate: 0.1,
});
