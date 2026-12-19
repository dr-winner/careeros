import { describe, expect, it } from "vitest";
import { FIT_PREVIEW_KEY, FIT_PREVIEW_TTL_MS } from "./fit-journey";
import {
  FIT_HANDOFF_KEY,
  clearFitHandoff,
  dropFitHandoffText,
  fitAuthBannerCopy,
  fitAuthBannerState,
  hasFitHandoff,
  readFitHandoff,
  saveFitHandoff,
  signInRedirect,
  signUpRedirect,
} from "./fit-handoff";
import { suggestAlertFromAdvert } from "./fit-alert-suggestion";

const cv = `${"Fictional analyst with SQL and Excel experience. ".repeat(8)}Skills include reporting.`;
const job = "Junior Data Analyst, Accra. Clean weekly sales data, query records with SQL, and prepare Excel summaries for the operations team.";

function testStorage() {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => void entries.set(key, value),
    removeItem: (key: string) => void entries.delete(key),
  };
}

describe("fit text handoff", () => {
  it("stores the paste only after an explicit save and keeps it out of the score summary", () => {
    const storage = testStorage();
    storage.setItem(FIT_PREVIEW_KEY, '{"fitScore":70,"missingCount":1,"expiresAt":999}');
    expect(saveFitHandoff(storage, `  ${cv}  `, `  ${job}  `, 1000)).toBe(true);
    const stored = JSON.parse(storage.getItem(FIT_HANDOFF_KEY)!);
    expect(Object.keys(stored).sort()).toEqual(["cvText", "expiresAt", "jobText"]);
    expect(stored).toEqual({ cvText: cv, jobText: job, expiresAt: 1000 + FIT_PREVIEW_TTL_MS });
    expect(storage.getItem(FIT_PREVIEW_KEY)).toBe('{"fitScore":70,"missingCount":1,"expiresAt":999}');
    expect(JSON.stringify(stored)).not.toMatch(/https?:|searchParams|utm_/);
  });

  it("refuses a short or oversized paste and does not write a key", () => {
    const storage = testStorage();
    expect(saveFitHandoff(storage, "too short", job, 1000)).toBe(false);
    expect(saveFitHandoff(storage, cv, "too short", 1000)).toBe(false);
    expect(saveFitHandoff(storage, "x".repeat(15001), job, 1000)).toBe(false);
    expect(storage.getItem(FIT_HANDOFF_KEY)).toBeNull();
    expect(hasFitHandoff(storage, 1001)).toBe(false);
  });

  it("lets the first signed-in account claim the paste and drops each part after it is used", () => {
    const storage = testStorage();
    saveFitHandoff(storage, cv, job, 1000);
    expect(readFitHandoff(storage, 1001)?.cvText).toBe(cv);
    expect(readFitHandoff(storage, 1002, "fictional-a")?.jobText).toBe(job);
    expect(readFitHandoff(storage, 1003, "fictional-b")).toBeNull();
    expect(storage.getItem(FIT_HANDOFF_KEY)).toBeNull();

    saveFitHandoff(storage, cv, job, 2000);
    readFitHandoff(storage, 2001, "fictional-a");
    const afterCv = dropFitHandoffText(storage, "cv", 2002, "fictional-a");
    expect(afterCv).toMatchObject({ cvText: "", jobText: job });
    expect(dropFitHandoffText(storage, "job", 2003, "fictional-a")).toBeNull();
    expect(hasFitHandoff(storage, 2004)).toBe(false);
  });

  it("deletes malformed, expired, and cleared handoffs", () => {
    const storage = testStorage();
    storage.setItem(FIT_HANDOFF_KEY, "{");
    expect(readFitHandoff(storage, 10)).toBeNull();
    storage.setItem(FIT_HANDOFF_KEY, JSON.stringify({ cvText: cv, jobText: job, expiresAt: 10 + FIT_PREVIEW_TTL_MS + 5 }));
    expect(readFitHandoff(storage, 10)).toBeNull();
    saveFitHandoff(storage, cv, job, 3000);
    expect(readFitHandoff(storage, 3000 + FIT_PREVIEW_TTL_MS)).toBeNull();
    saveFitHandoff(storage, cv, job, 4000);
    clearFitHandoff(storage);
    expect(readFitHandoff(storage, 4001)).toBeNull();
  });

  it("sends account creation to the dashboard only when a handoff exists", () => {
    expect(signUpRedirect(true)).toBe("/dashboard");
    expect(signUpRedirect(false)).toBe("/guided-onboarding");
    expect(signInRedirect(true)).toBe("/dashboard");
    expect(signInRedirect(false)).toBeUndefined();
    expect(JSON.stringify([signUpRedirect(true), signInRedirect(true)])).not.toContain(cv.slice(0, 24));
  });
});

describe("fit auth banner state", () => {
  it("returns no banner when the handoff is missing, expired, or malformed", () => {
    const storage = testStorage();
    expect(fitAuthBannerState(storage, 1000)).toBeNull();
    saveFitHandoff(storage, cv, job, 1000);
    expect(fitAuthBannerState(storage, 1000 + FIT_PREVIEW_TTL_MS)).toBeNull();
    storage.setItem(FIT_HANDOFF_KEY, "{");
    expect(fitAuthBannerState(storage, 10)).toBeNull();
  });

  it("shows a calm banner for a valid handoff and never includes the CV text", () => {
    const storage = testStorage();
    saveFitHandoff(storage, cv, job, 1000);
    const state = fitAuthBannerState(storage, 1001);
    expect(state).toEqual({ hasCv: true, hasJob: true, roleTitle: "Junior Data Analyst" });
    expect(JSON.stringify(state)).not.toContain(cv.slice(0, 24));
    const copy = fitAuthBannerCopy(state!);
    expect(copy.body).toContain("Junior Data Analyst");
    expect(copy.body).toContain("ready in this tab");
    expect(copy.body).toContain("save them right after you finish");
    expect(copy.privacy).toContain("this browser tab only");
    expect(copy.privacy).toContain("not saved unless you finish and save it");
    expect(JSON.stringify(copy)).not.toContain(cv.slice(0, 24));
    expect(JSON.stringify(copy)).not.toContain("Clean weekly sales data");
  });

  it("still shows a banner when the advert has no short role title", () => {
    const storage = testStorage();
    const untitled = "A vacancy is now open. Please send a fictional application to the office team this week, with a short note about your recent work.";
    saveFitHandoff(storage, cv, untitled, 2000);
    expect(fitAuthBannerState(storage, 2001)).toEqual({ hasCv: true, hasJob: true, roleTitle: null });
    expect(fitAuthBannerCopy({ hasCv: true, hasJob: true, roleTitle: null }).body).toContain("Your CV and job advert");
  });

  it("describes a leftover CV or advert after one part has already been used", () => {
    const storage = testStorage();
    saveFitHandoff(storage, cv, job, 3000);
    dropFitHandoffText(storage, "job", 3001);
    expect(fitAuthBannerState(storage, 3002)).toEqual({ hasCv: true, hasJob: false, roleTitle: null });
    expect(fitAuthBannerCopy({ hasCv: true, hasJob: false, roleTitle: null }).body).toContain("Your CV from this fit check");
    saveFitHandoff(storage, cv, job, 4000);
    dropFitHandoffText(storage, "cv", 4001);
    expect(fitAuthBannerState(storage, 4002)).toEqual({ hasCv: false, hasJob: true, roleTitle: "Junior Data Analyst" });
    expect(fitAuthBannerCopy({ hasCv: false, hasJob: true, roleTitle: "Junior Data Analyst" }).body).toContain("Junior Data Analyst advert");
  });
});

describe("alert suggestion from an advert", () => {
  it("suggests a short role title and a known place, not the advert", () => {
    const suggestion = suggestAlertFromAdvert(
      "Junior Data Analyst, Accra\nClean weekly sales data and build Excel summaries. This role is hybrid.",
    );
    expect(suggestion).toEqual({
      name: "Junior Data Analyst",
      searchQuery: "Junior Data Analyst",
      location: "Accra",
      workMode: "Hybrid",
    });
    expect(suggestion?.searchQuery.length).toBeLessThanOrEqual(200);
  });

  it("reads a title from a one-line advert and leaves mixed work modes blank", () => {
    const advert = "Data Analyst: build and present weekly KPI dashboards using Excel, SQL and Power BI. The team is remote or hybrid.";
    const suggestion = suggestAlertFromAdvert(advert);
    expect(suggestion).toMatchObject({ name: "Data Analyst", searchQuery: "Data Analyst", location: "", workMode: "" });
    expect(suggestion?.searchQuery).not.toBe(advert);
  });

  it("finds a role inside a sentence and a single remote flag", () => {
    expect(suggestAlertFromAdvert(
      "We are hiring a junior data analyst to clean fictional sales records. The work is remote.",
    )).toMatchObject({ searchQuery: "junior data analyst", workMode: "Remote", location: "" });
  });

  it("returns nothing when the advert has no role the alert can match", () => {
    expect(suggestAlertFromAdvert("A vacancy is now open. Please send a fictional application to the office team.")).toBeNull();
  });
});
