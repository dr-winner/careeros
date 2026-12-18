import { describe, expect, it } from "vitest";
import type { Breadcrumb, ErrorEvent, Log } from "@sentry/nextjs";
import {
  SENTRY_REPLAY_MASKS,
  SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE,
  SENTRY_REPLAYS_SESSION_SAMPLE_RATE,
  scrubSentryBreadcrumb,
  scrubSentryEvent,
  scrubSentryLog,
  sentryTracesSampleRate,
} from "./sentry-scrub";

const cv = "UNIQUE_CV_MARKER analysed sales for 3 regions";

describe("sentry privacy settings", () => {
  it("samples about one trace in ten on the live site and masks error replays", () => {
    expect(sentryTracesSampleRate("production")).toBe(0.1);
    expect(sentryTracesSampleRate("development")).toBe(1);
    expect(sentryTracesSampleRate("test")).toBe(1);
    expect(SENTRY_REPLAYS_SESSION_SAMPLE_RATE).toBe(0);
    expect(SENTRY_REPLAYS_ON_ERROR_SAMPLE_RATE).toBe(1);
    expect(SENTRY_REPLAY_MASKS).toEqual({
      maskAllText: true,
      maskAllInputs: true,
      blockAllMedia: true,
      networkCaptureBodies: false,
    });
  });
});

describe("scrubSentryEvent", () => {
  it("drops request bodies, textarea breadcrumbs, and jobText or cvText fields", () => {
    const event = {
      message: "Fit preview error",
      request: {
        url: "https://careeros.live/api/fit-preview",
        data: { jobText: "Data analyst role", cvText: cv },
        cookies: { session: "secret" },
        headers: { "Content-Type": "application/json", Authorization: "Bearer secret", Cookie: "sid=1" },
      },
      extra: { cvText: cv, cvBaseline: cv, coverLetter: cv, cvData: cv, note: "kept" },
      contexts: { payload: { job_text: "advert", nested: { textarea: "pasted" } } },
      breadcrumbs: [
        { category: "ui.input", message: cv, data: { target: "textarea#fit-cv-input" } },
        { category: "fetch", message: "POST /api/fit-preview", data: { url: "/api/fit-preview", body: JSON.stringify({ cvText: cv }), status_code: 500 } },
        { category: "ui.click", message: "Score my fit" },
      ],
      exception: { values: [{ type: "Error", value: `provider failed cvText: "${cv}"` }] },
    } as unknown as ErrorEvent;

    const scrubbed = scrubSentryEvent(event);
    expect(scrubbed.request?.data).toBeUndefined();
    expect(scrubbed.request?.cookies).toBeUndefined();
    expect(scrubbed.request?.headers?.Authorization).toBe("[redacted]");
    expect(scrubbed.request?.headers?.Cookie).toBe("[redacted]");
    expect(scrubbed.request?.headers?.["Content-Type"]).toBe("application/json");
    expect(scrubbed.extra).toMatchObject({
      cvText: "[redacted]",
      cvBaseline: "[redacted]",
      coverLetter: "[redacted]",
      cvData: "[redacted]",
      note: "kept",
    });
    expect(scrubbed.contexts).toMatchObject({
      payload: { job_text: "[redacted]", nested: { textarea: "[redacted]" } },
    });
    expect(scrubbed.breadcrumbs?.map((breadcrumb) => breadcrumb.category)).toEqual(["fetch", "ui.click"]);
    expect(scrubbed.breadcrumbs?.[0]?.data?.body).toBeUndefined();
    expect(JSON.stringify(scrubbed)).not.toContain("UNIQUE_CV_MARKER");
    expect(JSON.stringify(scrubbed)).not.toContain("Data analyst role");
    expect(scrubbed.message).toBe("Fit preview error");
    expect(scrubbed.exception?.values?.[0]?.value).toBe("[redacted]");
  });
});

describe("scrubSentryBreadcrumb", () => {
  it("drops input breadcrumbs and fetch bodies", () => {
    expect(scrubSentryBreadcrumb({ category: "ui.input", message: cv } as Breadcrumb)).toBeNull();
    const fetch = scrubSentryBreadcrumb({
      category: "xhr",
      message: 'POST {"cvText":"UNIQUE_CV_MARKER"}',
      data: { requestBody: cv, url: "/api/fit-preview" },
    } as Breadcrumb);
    expect(fetch?.data?.requestBody).toBeUndefined();
    expect(fetch?.message).toBe("[redacted]");
    expect(JSON.stringify(fetch)).not.toContain("UNIQUE_CV_MARKER");
  });
});

describe("scrubSentryLog", () => {
  it("redacts log lines that carry the paste fields", () => {
    const log = scrubSentryLog({
      level: "warn",
      message: `Groq failed cvText=${cv}`,
      attributes: { jobText: "advert", provider: "groq" },
    } as Log);
    expect(log.message).toBe("[redacted]");
    expect(log.attributes).toMatchObject({ jobText: "[redacted]", provider: "groq" });

    const pack = scrubSentryLog({
      level: "warn",
      message: `stored cvBaseline="${cv}"`,
      attributes: { cvBaseline: cv, outcome: "approved" },
    } as Log);
    expect(pack.message).toBe("[redacted]");
    expect(pack.attributes).toMatchObject({ cvBaseline: "[redacted]", outcome: "approved" });
    expect(JSON.stringify(pack)).not.toContain("UNIQUE_CV_MARKER");
  });
});
