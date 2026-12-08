import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "@/app/api/cron/alerts/route";
import { asGhanaEmployerAlertJob, shouldLoadGhanaEmployerJobs } from "./employer-alert-jobs";

const mocks = vi.hoisted(() => ({
  findSearches: vi.fn(),
  updateSearch: vi.fn(),
  findJobs: vi.fn(),
  sendEmail: vi.fn(),
  sendSms: vi.fn(),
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
  isMoolreSmsConfigured: () => false,
  sendSms: mocks.sendSms,
}));

const now = new Date("2026-12-08T08:00:00Z");
const accra = {
  id: "synthetic-job",
  title: "Backend Engineer",
  companyName: "Fixture Employer",
  location: "Accra, Ghana",
  workMode: "On-site",
  seniorityLevel: "Senior",
  postedAt: new Date("2026-12-07T10:00:00Z"),
  applicationUrl: "https://example.test/job",
};
const query = (id: string, location: string, workMode = "On-site", seniority = "Senior") => ({
  id, name: "Backend", searchQuery: "backend engineer", location, workMode, seniority,
  alertFrequency: "daily", lastNotified: null,
  user: { email: `${id}@example.test`, fullName: null, smsAlerts: false },
});

describe("approved local employer alerts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now);
    vi.stubEnv("CRON_SECRET", "fixture-only");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ jobs: [] })));
    vi.clearAllMocks();
    mocks.findJobs.mockResolvedValue([accra]);
    mocks.sendEmail.mockResolvedValue({ data: { id: "fixture" }, error: null });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  const run = () => GET(new NextRequest("https://careeros.test/api/cron/alerts", {
    headers: { Authorization: "Bearer fixture-only" },
  }));

  it("rejects drift in employer labels rather than trusting the Ghana default", () => {
    expect(asGhanaEmployerAlertJob({ ...accra, location: "Lagos, Nigeria" })).toBeNull();
    expect(asGhanaEmployerAlertJob({ ...accra, postedAt: null })).toBeNull();
    expect(asGhanaEmployerAlertJob({ ...accra, workMode: "Remote" })).toBeNull();
    expect(asGhanaEmployerAlertJob({ ...accra, applicationUrl: "#" })).toBeNull();
    expect(asGhanaEmployerAlertJob(accra)?.seniorityLevel).toBe("Senior");
  });

  it("reads only currently approved, dated, unexpired postings once for Ghana alerts", async () => {
    mocks.findSearches.mockResolvedValue([
      query("city", "Accra, Ghana"),
      query("nation", "GH"),
      query("wrong-city", "Kumasi, Ghana"),
      query("remote", "Ghana", "Remote"),
      query("different-level", "Ghana", "On-site", "Entry-Level"),
    ]);
    const response = await run();

    expect(response.status).toBe(200);
    expect(mocks.findJobs).toHaveBeenCalledTimes(1);
    expect(mocks.findJobs).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        externalSource: "employer",
        status: "active",
        country: "GH",
        postedAt: { gte: new Date("2026-12-01T08:00:00Z"), lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      take: 200,
    }));
    expect(mocks.sendEmail.mock.calls.map(([mail]) => mail.to)).toEqual([
      "city@example.test", "nation@example.test",
    ]);
    expect(mocks.sendEmail.mock.calls[0][0].html).toContain(accra.applicationUrl);
    expect(mocks.sendSms).not.toHaveBeenCalled();
  });

  it("does not read Ghana employer postings for exclusively remote or foreign alerts", async () => {
    expect(shouldLoadGhanaEmployerJobs(query("test", "Ghana", "Remote"))).toBe(false);
    mocks.findSearches.mockResolvedValue([query("remote", "Ghana", "Remote"), query("other", "Nigeria")]);
    expect((await run()).status).toBe(200);
    expect(mocks.findJobs).not.toHaveBeenCalled();
    expect(mocks.sendEmail).not.toHaveBeenCalled();
  });
});
