import type { CaptureResult, CapturedNetworkRequest } from "posthog-js";

// Autocapture stays on for links, buttons, and forms. Text boxes are excluded
// so a paste cannot become an event. Session replay, if the project turns it
// on, masks inputs and drops request bodies.
export const POSTHOG_AUTOCAPTURE_ELEMENTS = ["a", "button", "form", "label"] as const;

export const POSTHOG_SESSION_RECORDING = {
  maskAllInputs: true,
  maskTextSelector: "textarea, input",
  recordBody: false,
} as const;

const SENSITIVE_KEYS = new Set([
  "jobtext",
  "cvtext",
  "parsedtext",
  "resumetext",
  "jobdescription",
  "textarea",
  "prompt",
  "coverletter",
  "cvbaseline",
  "cvdata",
  "structuredcv",
]);

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[_-]/g, "");
}

function scrubProperties(value: unknown, key?: string): unknown {
  if (key && SENSITIVE_KEYS.has(normalizeKey(key))) return "[redacted]";
  if (Array.isArray(value)) return value.map((item) => scrubProperties(item));
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const [childKey, child] of Object.entries(record)) {
      record[childKey] = scrubProperties(child, childKey);
    }
    return record;
  }
  return value;
}

function elementChain(properties: Record<string, unknown>): string {
  return `${properties.$el_tag ?? ""} ${properties.$elements_chain ?? ""} ${properties.$element_type ?? ""}`;
}

export function scrubPostHogCapture(event: CaptureResult | null): CaptureResult | null {
  if (!event) return null;
  if (event.event === "$copy_autocapture") return null;
  const properties = event.properties ?? {};
  if (
    (event.event === "$autocapture" || event.event === "$rageclick")
    && /textarea|\binput\b/i.test(elementChain(properties))
  ) {
    return null;
  }
  scrubProperties(properties);
  scrubProperties(event.$set);
  if (typeof properties.$el_text === "string" && properties.$el_text.length > 180) {
    properties.$el_text = "[redacted]";
  }
  event.properties = properties;
  return event;
}

export function stripPostHogNetworkBodies(request: CapturedNetworkRequest): CapturedNetworkRequest {
  request.requestBody = null;
  request.responseBody = null;
  return request;
}
