// This file configures the initialization of Sentry on the client.
// The config you add here will be used whenever a page is loaded.
import * as Sentry from "@sentry/nextjs";
import {
  SENTRY_REPLAY_MASKS,
  SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE,
  SENTRY_REPLAYS_SESSION_SAMPLE_RATE,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentryLog,
  sentryTracesSampleRate,
} from "./src/lib/sentry-scrub";

Sentry.init({
  dsn: "https://dc3cab50d21cb2053660eb821e38f78a@o4511212779077632.ingest.us.sentry.io/4511212798935040",

  tracesSampleRate: sentryTracesSampleRate(),

  enableLogs: true,

  sendDefaultPii: false,

  integrations: [Sentry.replayIntegration(SENTRY_REPLAY_MASKS)],

  replaysSessionSampleRate: SENTRY_REPLAYS_SESSION_SAMPLE_RATE,
  replaysOnErrorSampleRate: SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE,

  beforeSend: scrubSentryEvent,
  beforeBreadcrumb: scrubSentryBreadcrumb,
  beforeSendLog: scrubSentryLog,
});
