import { describe, expect, it } from "vitest";
import type { CaptureResult, CapturedNetworkRequest } from "posthog-js";
import {
  POSTHOG_AUTOCAPTURE_ELEMENTS,
  POSTHOG_SESSION_RECORDING,
  scrubPostHogCapture,
  stripPostHogNetworkBodies,
} from "./posthog-privacy";

const cv = "UNIQUE_CV_MARKER with SQL and Excel";

function capture(event: string, properties: Record<string, unknown>): CaptureResult {
  return { uuid: "1", event, properties, timestamp: new Date() };
}

describe("PostHog privacy", () => {
  it("does not autocapture text boxes and masks recording inputs", () => {
    expect(POSTHOG_AUTOCAPTURE_ELEMENTS).not.toContain("textarea");
    expect(POSTHOG_AUTOCAPTURE_ELEMENTS).not.toContain("input");
    expect(POSTHOG_SESSION_RECORDING).toMatchObject({
      maskAllInputs: true,
      maskTextSelector: "textarea, input",
      recordBody: false,
    });
  });

  it("strips pasted text from event properties and recorded network bodies", () => {
    const kept = scrubPostHogCapture(capture("fit_preview_completed", { jobText: cv, cvText: cv, reason: "ok" }));
    expect(kept?.properties).toMatchObject({ jobText: "[redacted]", cvText: "[redacted]", reason: "ok" });
    expect(JSON.stringify(kept)).not.toContain("UNIQUE_CV_MARKER");

    const pack = scrubPostHogCapture(capture("application_pack", {
      coverLetter: cv,
      cvBaseline: cv,
      cvData: cv,
      structuredCv: cv,
      cv_status: "ready",
      submitted: false,
    }));
    expect(pack?.properties).toMatchObject({
      coverLetter: "[redacted]",
      cvBaseline: "[redacted]",
      cvData: "[redacted]",
      structuredCv: "[redacted]",
      cv_status: "ready",
      submitted: false,
    });
    expect(JSON.stringify(pack)).not.toContain("UNIQUE_CV_MARKER");

    const button = scrubPostHogCapture(capture("$autocapture", { $el_text: "Score my fit", $elements_chain: "button" }));
    expect(button?.properties.$el_text).toBe("Score my fit");

    expect(scrubPostHogCapture(capture("$autocapture", {
      $el_text: cv,
      $elements_chain: "form > textarea#fit-cv-input",
    }))).toBeNull();
    expect(scrubPostHogCapture(capture("$copy_autocapture", { $el_text: cv }))).toBeNull();

    const long = scrubPostHogCapture(capture("$autocapture", { $el_text: "x".repeat(181), $elements_chain: "button" }));
    expect(long?.properties.$el_text).toBe("[redacted]");

    const request = stripPostHogNetworkBodies({
      name: "/api/fit-preview",
      entryType: "resource",
      startTime: 0,
      duration: 1,
      toJSON() { return {}; },
      requestBody: JSON.stringify({ cvText: cv, jobText: "advert" }),
      responseBody: cv,
    } as CapturedNetworkRequest);
    expect(request.requestBody).toBeNull();
    expect(request.responseBody).toBeNull();
  });
});
