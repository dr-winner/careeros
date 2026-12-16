// This file configures the initialization of Sentry on the client.
// The added config here will be used whenever a users loads a page in their browser.
// https://docs.sentry.io/platforms/javascript/guides/nextjs/

import * as Sentry from "@sentry/nextjs";
import {
  SENTRY_REPLAY_MASKS,
  SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE,
  SENTRY_REPLAYS_SESSION_SAMPLE_RATE,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentryLog,
  sentryTracesSampleRate,
} from "./lib/sentry-scrub";

Sentry.init({
  dsn: "https://dc3cab50d21cb2053660eb821e38f78a@o4511212779077632.ingest.us.sentry.io/4511212798935040",

  integrations: [Sentry.replayIntegration(SENTRY_REPLAY_MASKS)],

  tracesSampleRate: sentryTracesSampleRate(),

  enableLogs: true,

  replaysSessionSampleRate: SENTRY_REPLAYS_SESSION_SAMPLE_RATE,

  replaysOnErrorSampleRate: SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE,

  sendDefaultPii: false,

  beforeSend: scrubSentryEvent,
  beforeBreadcrumb: scrubSentryBreadcrumb,
  beforeSendLog: scrubSentryLog,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
