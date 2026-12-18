import type { Breadcrumb, ErrorEvent, Log } from "@sentry/nextjs";

// Normal visits are not replayed. Error replays stay on only with these masks,
// on every page. That is simpler than turning them off for / and /cv-fit-check
// alone, and people also paste CVs on signed-in pages.
export const SENTRY_REPLAY_MASKS = {
  maskAllText: true,
  maskAllInputs: true,
  blockAllMedia: true,
  networkCaptureBodies: false,
} as const;

export const SENTRY_REPLAYS_SESSION_SAMPLE_RATE = 0;
export const SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE = 1;

const SENSITIVE_KEYS = new Set([
  "jobtext",
  "cvtext",
  "parsedtext",
  "resumetext",
  "jobdescription",
  "textarea",
  "textareavalue",
  "prompt",
  "coverletter",
  "cvbaseline",
  "cvdata",
  "structuredcv",
  "password",
  "authorization",
  "cookie",
  "cookies",
  "setcookie",
]);

const REQUEST_BODY_KEYS = new Set([
  "body",
  "requestbody",
  "responsebody",
  "requestdata",
]);

export function sentryTracesSampleRate(nodeEnv = process.env.NODE_ENV): number {
  return nodeEnv === "production" ? 0.1 : 1;
}

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[_-]/g, "");
}

export function containsSensitivePayload(value: string): boolean {
  return /["']?(?:job[\s_-]*text|cv[\s_-]*text|cv[\s_-]*baseline|cover[\s_-]*letter|structured[\s_-]*cv)["']?\s*[:=]/i.test(value);
}

function scrubUnknown(value: unknown, key?: string): unknown {
  if (key && SENSITIVE_KEYS.has(normalizeKey(key))) return "[redacted]";
  if (typeof value === "string") return containsSensitivePayload(value) ? "[redacted]" : value;
  if (Array.isArray(value)) return value.map((item) => scrubUnknown(item));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const [childKey, child] of Object.entries(record)) {
      record[childKey] = scrubUnknown(child, childKey);
    }
  }
  return value;
}

function stripRequestBodies(data: Record<string, unknown> | undefined) {
  if (!data) return;
  for (const key of Object.keys(data)) {
    if (REQUEST_BODY_KEYS.has(normalizeKey(key))) delete data[key];
  }
}

export function scrubSentryBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb | null {
  if (breadcrumb.category === "ui.input") return null;
  if (breadcrumb.category === "fetch" || breadcrumb.category === "xhr" || breadcrumb.category === "http") {
    stripRequestBodies(breadcrumb.data);
  }
  if (breadcrumb.message && containsSensitivePayload(breadcrumb.message)) {
    breadcrumb.message = "[redacted]";
  }
  if (breadcrumb.data) scrubUnknown(breadcrumb.data);
  return breadcrumb;
}

export function scrubSentryEvent<T extends ErrorEvent>(event: T): T {
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    const headers = event.request.headers;
    if (headers) {
      for (const header of Object.keys(headers)) {
        if (/cookie|authorization|token/i.test(header)) headers[header] = "[redacted]";
      }
    }
  }
  if (event.breadcrumbs) {
    event.breadcrumbs = event.breadcrumbs
      .map((breadcrumb) => scrubSentryBreadcrumb(breadcrumb))
      .filter((breadcrumb): breadcrumb is Breadcrumb => breadcrumb !== null);
  }
  if (event.message && containsSensitivePayload(event.message)) event.message = "[redacted]";
  if (event.logentry?.message && containsSensitivePayload(event.logentry.message)) {
    event.logentry.message = "[redacted]";
  }
  for (const exception of event.exception?.values ?? []) {
    if (exception.value && containsSensitivePayload(exception.value)) exception.value = "[redacted]";
  }
  scrubUnknown(event.extra);
  scrubUnknown(event.contexts);
  return event;
}

export function scrubSentryLog(log: Log): Log {
  const message = typeof log.message === "string" ? log.message : "";
  if (containsSensitivePayload(message)) {
    log.message = "[redacted]";
  }
  if (log.attributes) scrubUnknown(log.attributes);
  return log;
}
