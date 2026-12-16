// This file configures the initialization of Sentry on the server.
// The config you add here will be used whenever the server handles a request.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import { scrubSentryBreadcrumb, scrubSentryEvent, scrubSentryLog, sentryTracesSampleRate } from "./src/lib/sentry-scrub";

Sentry.init({
  dsn: "https://dc3cab50d21cb2053660eb821e38f78a@o4511212779077632.ingest.us.sentry.io/4511212798935040",

  tracesSampleRate: sentryTracesSampleRate(),

  enableLogs: true,

  sendDefaultPii: false,

  beforeSend: scrubSentryEvent,
  beforeBreadcrumb: scrubSentryBreadcrumb,
  beforeSendLog: scrubSentryLog,
});
