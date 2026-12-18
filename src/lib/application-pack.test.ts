import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PACK_EFFECTS,
  PACK_GENERATOR_PATHS,
  PACK_REVIEW_ACTIONS,
  applicationPackAnalytics,
  applicationPackIntro,
  assembleApplicationPack,
  assertPackStaysOnDevice,
  formatStructuredCv,
  isStrongMatch,
  packGeneratorCalls,
  preferredCvText,
  readStructuredCv,
  settleApplicationPack,
} from "./application-pack";

const CV_MARKER = "FICTIONAL_CV_MARKER Ama keeps the Saturday market stall books";
const ADVERT_MARKER = "FICTIONAL_ADVERT_MARKER Saturday stock counts in Osu";

const job = {
  jobTitle: "Market operations lead",
  companyName: "Osu Provisions",
  jobDescription: `Coordinate ${ADVERT_MARKER} and the weekday deliveries.`,
};

describe("application pack assembly", () => {
  it("plans a premium CV rewrite and a cover letter from the existing request shapes", () => {
    const plan = assembleApplicationPack({ isPremium: true, cvText: `  ${CV_MARKER}  `, ...job });

    expect(plan.cv).toEqual({
      status: "ready",
      rewrite: { cvText: CV_MARKER, role: "Market operations lead" },
    });
    expect(plan.coverLetter).toEqual({
      status: "ready",
      quota: "premium_unlimited",
      request: {
        jobTitle: "Market operations lead",
        companyName: "Osu Provisions",
        jobDescription: job.jobDescription,
        recipientName: null,
      },
    });
    expect(packGeneratorCalls(plan).map((call) => call.path)).toEqual([
      "/api/cv-regenerate",
      "/api/ai/cover-letter",
    ]);
    expect(plan.reviewActions).toEqual(PACK_REVIEW_ACTIONS);
  });

  it("keeps the tailored CV off a free account and still plans the cover letter", () => {
    const plan = assembleApplicationPack({ isPremium: false, cvText: CV_MARKER, ...job });

    expect(plan.cv).toEqual({ status: "premium_required", rewrite: null });
    expect(JSON.stringify(plan.cv)).not.toContain(CV_MARKER);
    expect(plan.coverLetter.quota).toBe("free_credit");
    expect(plan.coverLetter.request?.jobTitle).toBe("Market operations lead");
    expect(packGeneratorCalls(plan).map((call) => call.path)).toEqual(["/api/ai/cover-letter"]);
  });

  it("does not invent a rewrite when the saved CV text is missing", () => {
    const plan = assembleApplicationPack({ isPremium: true, cvText: "  ", ...job });
    expect(plan.cv.status).toBe("missing_cv");
    expect(plan.cv.rewrite).toBeNull();
    expect(packGeneratorCalls(plan)).toHaveLength(1);
  });

  it("skips the letter when the job has no title or company, and drops a blank advert", () => {
    const untitled = assembleApplicationPack({
      isPremium: true,
      cvText: CV_MARKER,
      jobTitle: "  ",
      companyName: "Osu Provisions",
      jobDescription: ADVERT_MARKER,
    });
    expect(untitled.coverLetter.status).toBe("missing_job");
    expect(untitled.coverLetter.request).toBeNull();
    expect(untitled.cv.rewrite?.role).toBe("general job applications");

    const blankAdvert = assembleApplicationPack({
      isPremium: false,
      jobTitle: "Buyer",
      companyName: "Osu Provisions",
      jobDescription: "   ",
    });
    expect(blankAdvert.coverLetter.request?.jobDescription).toBeNull();
  });

  it("uses the primary saved CV, the same preference as the cover letter route", () => {
    expect(preferredCvText([
      { isPrimary: false, parsedText: "later version" },
      { isPrimary: true, parsedText: `  ${CV_MARKER}  ` },
    ])).toBe(CV_MARKER);
    expect(preferredCvText([{ parsedText: "only one" }])).toBe("only one");
    expect(preferredCvText([])).toBe("");
    expect(preferredCvText(null)).toBe("");
  });

  it("turns a structured rewrite into text the user can read and edit", () => {
    const structured = readStructuredCv({
      name: "Ama Mensah",
      email: "ama@example.com",
      summary: "Keeps stall books and supplier orders.",
      experience: [{
        title: "Stall lead",
        company: "Osu Saturday Market",
        duration: "2022 – Present",
        bullets: [" Counted stock each Saturday. ", ""],
      }],
      education: [{ degree: "HND Accounting", institution: "Accra Technical", year: "2021" }],
      skills: ["Excel", " "],
    });
    expect(structured?.name).toBe("Ama Mensah");
    expect(formatStructuredCv(structured!)).toBe([
      "Ama Mensah",
      "ama@example.com",
      "",
      "Summary",
      "Keeps stall books and supplier orders.",
      "",
      "Experience",
      "Stall lead, Osu Saturday Market",
      "2022 – Present",
      "- Counted stock each Saturday.",
      "",
      "Education",
      "HND Accounting, Accra Technical, 2021",
      "",
      "Skills",
      "Excel",
    ].join("\n"));
    expect(readStructuredCv({ name: "Ama" })).toBeNull();
    expect(readStructuredCv(null)).toBeNull();
  });
});

describe("application pack never submits", () => {
  it("has no submit effect, no employer contact, and no document persistence", () => {
    const plan = assembleApplicationPack({ isPremium: true, cvText: CV_MARKER, ...job });
    expect(plan.effects).toEqual(PACK_EFFECTS);
    expect(plan.effects).toEqual({
      submitsApplication: false,
      contactsEmployer: false,
      persistsDocuments: false,
    });
    expect(PACK_GENERATOR_PATHS).toEqual(["/api/cv-regenerate", "/api/ai/cover-letter"]);
    expect(PACK_GENERATOR_PATHS).not.toContain("/api/applications");
    for (const call of packGeneratorCalls(plan)) {
      expect(call.path === "/api/cv-regenerate" || call.path === "/api/ai/cover-letter").toBe(true);
    }
    expect(() => assertPackStaysOnDevice(plan)).not.toThrow();
  });

  it("refuses a plan that would submit, contact an employer, or save the drafts", () => {
    const plan = assembleApplicationPack({ isPremium: true, cvText: CV_MARKER, ...job });
    expect(() => assertPackStaysOnDevice({
      ...plan,
      effects: { ...plan.effects, submitsApplication: true },
    })).toThrow(/outbound effect/);
    expect(() => assertPackStaysOnDevice({
      ...plan,
      effects: { ...plan.effects, contactsEmployer: true },
    })).toThrow(/outbound effect/);
    expect(() => assertPackStaysOnDevice({
      ...plan,
      effects: { ...plan.effects, persistsDocuments: true },
    })).toThrow(/outbound effect/);
  });

  it("approves and discards without a submit step", () => {
    expect(settleApplicationPack("approve")).toEqual({
      decision: "approve",
      submitted: false,
      contactedEmployer: false,
      persisted: false,
    });
    expect(settleApplicationPack("discard")).toEqual({
      decision: "discard",
      submitted: false,
      contactedEmployer: false,
      persisted: false,
    });
    expect(() => settleApplicationPack("submit")).toThrow(/no submit step/);
    expect(() => settleApplicationPack("contact_employer")).toThrow(/no submit step/);
  });

  it("records only status codes, never the CV or the advert", () => {
    const plan = assembleApplicationPack({ isPremium: true, cvText: CV_MARKER, ...job });
    const props = applicationPackAnalytics({
      cv: plan.cv.status === "ready" ? "ready" : plan.cv.status,
      letter: "ready",
      quota: plan.coverLetter.quota,
      outcome: "approved",
    });
    expect(props).toEqual({
      cv_status: "ready",
      letter_status: "ready",
      letter_quota: "premium_unlimited",
      outcome: "approved",
      submitted: false,
      contacted_employer: false,
    });
    const encoded = JSON.stringify(props);
    expect(encoded).not.toContain(CV_MARKER);
    expect(encoded).not.toContain(ADVERT_MARKER);
    expect(encoded).not.toContain("Osu Provisions");
    expect(Object.keys(props).sort()).toEqual([
      "contacted_employer",
      "cv_status",
      "letter_quota",
      "letter_status",
      "outcome",
      "submitted",
    ]);
  });

  it("keeps the job page panel on the two existing generators", () => {
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const panel = readFileSync(path.join(dir, "../components/application-pack-panel.tsx"), "utf8");
    const pdf = readFileSync(path.join(dir, "../components/application-pack-pdf.tsx"), "utf8");
    const page = readFileSync(path.join(dir, "../app/(dashboard)/jobs/[id]/page.tsx"), "utf8");
    const ui = `${panel}\n${pdf}`;

    const session = readFileSync(path.join(dir, "./application-pack-session.ts"), "utf8");
    const privacy = readFileSync(path.join(dir, "../app/privacy/page.tsx"), "utf8");
    const signOut = readFileSync(path.join(dir, "../components/clear-application-pack-on-sign-out.tsx"), "utf8");
    const dashboard = readFileSync(path.join(dir, "../app/(dashboard)/layout.tsx"), "utf8");

    expect(panel).toContain("packGeneratorCalls");
    expect(panel).toContain("settleApplicationPack");
    expect(panel).toContain("assertPackStaysOnDevice");
    expect(panel).toContain("applicationPackIntro");
    expect(panel).toContain("readApplicationPackSession");
    expect(panel).toContain("writeApplicationPackSession");
    expect(panel).toContain("clearApplicationPackSession");
    expect(panel).toContain("sessionStorage");
    expect(panel).not.toContain("One action prepares a CV tailored to this job and a cover letter");
    expect(panel).toContain("Approving keeps this pack in this browser tab for this job.");
    expect(panel).not.toContain("leaves this pack on this page");
    expect(ui).not.toContain("/api/applications");
    expect(ui).not.toContain("mailto:");
    expect(ui).not.toContain("localStorage");
    expect(ui).not.toContain("console.");
    expect(session).not.toContain("localStorage");
    expect(session).not.toContain("fetch(");
    expect(session).not.toContain("prisma");
    expect(session).not.toContain("console.");
    expect(signOut).toContain("clearAllApplicationPackSessions(sessionStorage)");
    expect(signOut).not.toContain("localStorage");
    expect(dashboard).toContain("clearAllApplicationPackSessions(sessionStorage)");
    expect(privacy).toContain("an application pack you prepare stays in this browser tab");
    expect(privacy).toContain("We do not write that draft to your account");
    expect(page).toContain("<ApplicationPackPanel");
    expect(page).toContain("jobId={job.id}");
    expect(page).toContain("Mark as applied");
    expect(page).not.toContain("application_pack");
  });
});

describe("strong match", () => {
  it("uses the job page threshold of 80", () => {
    expect(isStrongMatch(80)).toBe(true);
    expect(isStrongMatch(79.9)).toBe(false);
    expect(isStrongMatch(null)).toBe(false);
    expect(isStrongMatch(Number.NaN)).toBe(false);
  });
});

describe("application pack intro", () => {
  it("tells a free account that the pack is the cover letter and the tailored CV is Premium", () => {
    const free = applicationPackIntro({ isPremium: false, premiumLoaded: true, strong: false });
    expect(free).toBe("One action prepares a cover letter for this job. The tailored CV is Premium. Read the letter, edit it, then approve or discard it.");
    expect(free).not.toContain("CV tailored to this job and a cover letter");
    expect(free).not.toContain("Read both");

    const strongFree = applicationPackIntro({ isPremium: false, premiumLoaded: true, strong: true });
    expect(strongFree.startsWith("This is a strong match. ")).toBe(true);
    expect(strongFree).toContain("prepares a cover letter");
    expect(strongFree).not.toContain("CV tailored to this job and a cover letter");
  });

  it("keeps the Premium intro that prepares both documents", () => {
    expect(applicationPackIntro({ isPremium: true, premiumLoaded: true, strong: false })).toBe(
      "One action prepares a CV tailored to this job and a cover letter. Read both, edit them, then approve or discard them.",
    );
    expect(applicationPackIntro({ isPremium: true, premiumLoaded: true, strong: true })).toBe(
      "This is a strong match. One action prepares a CV tailored to this job and a cover letter. Read both, edit them, then approve or discard them.",
    );
  });

  it("does not promise a tailored CV before the plan is known", () => {
    const pending = applicationPackIntro({ isPremium: false, premiumLoaded: false, strong: false });
    expect(pending).not.toContain("CV tailored to this job and a cover letter");
    expect(pending).toContain("what your plan includes");
  });
});
