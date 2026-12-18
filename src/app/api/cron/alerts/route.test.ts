import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { ALERT_ADD_CV_NOTE, ALERT_RANKED_NOTE, ALERT_SMS_MAX_CHARS } from "@/lib/alert-fit";
import { scoreKeywordFit } from "@/lib/keyword-fit";
import { GET } from "./route";

const CV_MARKER = "UNIQUE_CV_MARKER Ama kept this curriculum vitae only in the resume record";
const ADVERT_MARKER = "FIXTURE_ADVERT_BODY";

const mocks = vi.hoisted(() => ({
  findSearches: vi.fn(),
  updateSearch: vi.fn(),
  findJobs: vi.fn(),
  sendEmail: vi.fn(),
  sendSms: vi.fn(),
  capture: vi.fn(),
  captureException: vi.fn(),
  generateWithFallback: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  prisma: {
    savedSearch: { findMany: mocks.findSearches, update: mocks.updateSearch },
    job: { findMany: mocks.findJobs },
  },
}));
vi.mock("@/lib/env", () => ({
  readEnv: () => "test-only",
  getEmailFrom: () => "alerts@example.test",
}));
vi.mock("resend", () => ({
  Resend: class { emails = { send: mocks.sendEmail }; },
}));
vi.mock("@/lib/moolre", () => ({
  isMoolreSmsConfigured: () => true,
  sendSms: mocks.sendSms,
}));
vi.mock("@/lib/posthog-server", () => ({
  getPostHogClient: () => ({ capture: mocks.capture }),
}));
vi.mock("@/lib/ai", () => ({
  generateWithFallback: mocks.generateWithFallback,
  AiUnavailableError: class AiUnavailableError extends Error {},
}));
vi.mock("@sentry/nextjs", () => ({
  captureException: mocks.captureException,
  captureMessage: mocks.capture,
}));

const now = new Date("2026-12-08T08:00:00Z");
const strongDescription = `Build services with Python and Docker. Write SQL queries for reporting tables and maintain internal tools with the team each week. ${ADVERT_MARKER}`;
const weakDescription = `Backend support using Excel spreadsheets and Microsoft Office. Handle customer service requests for the Accra office and keep files up to date. ${ADVERT_MARKER}`;
const skills = ["Python", "SQL", "Docker", "Git"];

function employerJob(overrides: Record<string, unknown>) {
  return {
    id: "job",
    title: "Backend Engineer",
    companyName: "Fixture Employer",
    location: "Accra, Ghana",
    workMode: "On-site",
    seniorityLevel: "Senior",
    postedAt: new Date("2026-12-07T12:00:00Z"),
    applicationUrl: "https://example.test/job",
    description: strongDescription,
    ...overrides,
  };
}

const jobs = [
  employerJob({
    id: "brief",
    companyName: "Brief Co",
    postedAt: new Date("2026-12-08T06:00:00Z"),
    applicationUrl: "https://example.test/brief",
    description: "Too short to score",
  }),
  employerJob({
    id: "weak",
    companyName: "Northwind Support",
    postedAt: new Date("2026-12-08T02:00:00Z"),
    applicationUrl: "https://example.test/weak",
    description: weakDescription,
  }),
  employerJob({
    id: "strong",
    companyName: "Ada Labs",
    postedAt: new Date("2026-12-07T12:00:00Z"),
    applicationUrl: "https://example.test/strong",
    description: strongDescription,
  }),
];

function searchFor(id: string, user: Record<string, unknown>) {
  return {
    id,
    name: "Backend roles",
    searchQuery: "backend engineer",
    location: "Accra, Ghana",
    workMode: "On-site",
    seniority: "Senior",
    alertFrequency: "daily",
    lastNotified: null,
    user,
  };
}

const scoredUser = {
  id: "user-ama",
  email: "ama@example.test",
  fullName: "Ama Mensah",
  phone: "233200000000",
  smsAlerts: true,
  headline: null,
  experience: null,
  desiredRole: null,
  resumes: [{
    id: "cv-1",
    parsedText: CV_MARKER,
    fileUrl: `https://files.example.test/${CV_MARKER}`,
    skills: skills.map((skillName) => ({ skillName })),
  }],
};

const noCvUser = {
  id: "user-kojo",
  email: "kojo@example.test",
  fullName: null,
  phone: "233200000001",
  smsAlerts: true,
  headline: "Backend engineer",
  experience: CV_MARKER,
  desiredRole: null,
  resumes: [],
};

function dumped(calls: unknown[][]): string {
  return calls.map((args) => args.map((arg) => {
    if (typeof arg === "string") return arg;
    if (arg instanceof Error) return `${arg.name} ${arg.message} ${arg.stack ?? ""}`;
    try { return JSON.stringify(arg); } catch { return String(arg); }
  }).join(" ")).join("\n");
}

describe("scored job alerts", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const info = vi.spyOn(console, "info").mockImplementation(() => {});

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    vi.stubEnv("CRON_SECRET", "fixture-only");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://careeros.live");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ jobs: [] })));
    vi.clearAllMocks();
    mocks.findJobs.mockResolvedValue(jobs);
    mocks.sendEmail.mockResolvedValue({ data: { id: "fixture" }, error: null });
    mocks.sendSms.mockResolvedValue({ ok: true, code: "SMS01" });
    mocks.updateSearch.mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  afterAll(() => {
    error.mockRestore();
    warn.mockRestore();
    log.mockRestore();
    info.mockRestore();
  });

  const run = () => GET(new NextRequest("https://careeros.test/api/cron/alerts", {
    headers: { Authorization: "Bearer fixture-only" },
  }));

  function outputs() {
    const email = mocks.sendEmail.mock.calls.map(([mail]) => `${mail.subject}\n${mail.html}`).join("\n");
    const sms = mocks.sendSms.mock.calls.flat().map((message) => JSON.stringify(message)).join("\n");
    const logs = dumped([...error.mock.calls, ...warn.mock.calls, ...log.mock.calls, ...info.mock.calls]);
    const analytics = JSON.stringify(mocks.capture.mock.calls) + JSON.stringify(mocks.captureException.mock.calls);
    return { email, sms, logs, analytics };
  }

  it("ranks matching jobs by CV fit and names the main missing skill", async () => {
    mocks.findSearches.mockResolvedValue([searchFor("ama", scoredUser)]);
    const strong = scoreKeywordFit(skills, strongDescription);
    const weak = scoreKeywordFit(skills, weakDescription);
    expect(strong.score).toBeGreaterThan(weak.score);
    expect(weak.missing[0]).toBeTruthy();

    const response = await run();
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({ success: true, emailsSent: 1, smsSent: 1 });

    const mail = mocks.sendEmail.mock.calls[0][0];
    const html = mail.html as string;
    expect(mail.subject).toBe(`New jobs matching "backend engineer" (3) · best fit ${strong.score}%`);
    expect(html).toContain("Hi Ama Mensah");
    expect(html).toContain(ALERT_RANKED_NOTE);
    expect(html.indexOf("Ada Labs")).toBeLessThan(html.indexOf("Northwind Support"));
    expect(html.indexOf("Northwind Support")).toBeLessThan(html.indexOf("Brief Co"));
    expect(html).toContain(`${strong.score}% fit · ${strong.verdict}`);
    expect(html).toContain(`${weak.score}% fit · ${weak.verdict}`);
    expect(html).toContain(`Missing: ${weak.missing[0]}`);
    expect(html.slice(html.indexOf("Brief Co"))).not.toMatch(/\d+% fit/);
    expect(html).not.toContain(ADVERT_MARKER);

    const sms = mocks.sendSms.mock.calls[0][0][0].message as string;
    expect(sms.length).toBeLessThanOrEqual(ALERT_SMS_MAX_CHARS);
    expect(sms).toContain(`Best fit ${strong.score}%: Backend Engineer at Ada Labs`);
    expect(sms).not.toContain(ADVERT_MARKER);

    const queried = JSON.stringify(mocks.findSearches.mock.calls);
    expect(queried).not.toContain("parsedText");
    expect(queried).not.toContain("fileUrl");
    expect(mocks.updateSearch).toHaveBeenCalledWith({
      where: { id: "ama" },
      data: { lastNotified: now },
    });
    expect(mocks.generateWithFallback).not.toHaveBeenCalled();
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.captureException).not.toHaveBeenCalled();
  });

  it("still sends the alert without a score when the user has no saved CV", async () => {
    mocks.findSearches.mockResolvedValue([searchFor("kojo", noCvUser)]);
    const response = await run();
    expect(response.status).toBe(200);

    const mail = mocks.sendEmail.mock.calls[0][0];
    const html = mail.html as string;
    expect(mail.subject).toBe('New jobs matching "backend engineer" (3)');
    expect(html).not.toMatch(/\d+% fit/);
    expect(html).not.toContain("Missing:");
    expect(html).toContain(ALERT_ADD_CV_NOTE);
    expect(html.indexOf("Brief Co")).toBeLessThan(html.indexOf("Northwind Support"));
    expect(html.indexOf("Northwind Support")).toBeLessThan(html.indexOf("Ada Labs"));
    expect(html).toContain("https://example.test/brief");

    const sms = mocks.sendSms.mock.calls[0][0][0].message as string;
    expect(sms).toBe(
      'CareerOS: 3 new jobs for "backend engineer". Top match: Backend Engineer at Brief Co +2 more. https://careeros.live/alerts',
    );
    expect(sms).not.toContain("Best fit");
  });

  it("does not leak CV text into email, SMS, logs, or analytics", async () => {
    mocks.findSearches.mockResolvedValue([
      searchFor("ama", scoredUser),
      searchFor("kojo", noCvUser),
    ]);
    mocks.sendEmail.mockRejectedValueOnce(new Error("mailbox unavailable"));

    const response = await run();
    expect(response.status).toBe(200);
    const body = JSON.stringify(await response.json());
    const { email, sms, logs, analytics } = outputs();
    const leaked = [email, sms, logs, analytics, body].join("\n");
    expect(leaked).not.toContain("UNIQUE_CV_MARKER");
    expect(mocks.capture).not.toHaveBeenCalled();
    expect(mocks.captureException).not.toHaveBeenCalled();
    expect(mocks.generateWithFallback).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });
});
