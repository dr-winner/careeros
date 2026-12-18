import { describe, expect, it } from "vitest";
import {
  ALERT_ADD_CV_NOTE,
  ALERT_NO_DETAIL_NOTE,
  ALERT_RANKED_NOTE,
  ALERT_SCORE_CAP,
  ALERT_SMS_MAX_CHARS,
  alertNote,
  buildAlertSms,
  prepareAlertJobs,
  scoreAlertJob,
  skillsForSavedCv,
} from "./alert-fit";
import { scoreKeywordFit } from "./keyword-fit";

const CV_MARKER = "UNIQUE_CV_MARKER full curriculum vitae pasted here";

describe("scoreAlertJob", () => {
  it("matches the signed-in keyword score and skips thin or unscored adverts", () => {
    const description = `<p>${"Python developer building internal services for the Accra team. ".repeat(3)}</p>`;
    const scored = scoreAlertJob(["Python"], description);
    const fit = scoreKeywordFit(["Python"], description.replace(/<[^>]*>/g, " "));
    expect(scored.fitScore).toBe(fit.score);
    expect(scored.fitScore).toBe(100);
    expect(scoreAlertJob(["Python"], "Python").fitScore).toBeNull();
    expect(scoreAlertJob(["Python"], "Join a growing team and help the business move faster across several markets this quarter.").fitScore).toBeNull();
  });
});

describe("prepareAlertJobs", () => {
  it("orders scored jobs by fit and leaves jobs past the cap unscored", () => {
    const skills = ["Python", "SQL", "Docker"];
    const strong = "Build services with Python and Docker. Write SQL queries for reporting tables and maintain internal tools with the team each week.";
    const weak = "Backend support using Excel spreadsheets and Microsoft Office. Handle customer service requests for the Accra office and keep files up to date.";
    const jobs = Array.from({ length: ALERT_SCORE_CAP + 1 }, (_, index) => ({
      id: `job-${index}`,
      postedAt: new Date(Date.UTC(2026, 11, 8, 7, 0, 0) - index * 60_000),
      description: index === 1 || index === ALERT_SCORE_CAP ? strong : weak,
    }));

    const prepared = prepareAlertJobs(jobs, skills);
    expect(prepared.total).toBe(ALERT_SCORE_CAP + 1);
    expect(prepared.ranked).toBe(true);
    expect(prepared.jobs).toHaveLength(ALERT_SCORE_CAP);
    expect(prepared.jobs.some((job) => job.id === `job-${ALERT_SCORE_CAP}`)).toBe(false);
    expect(prepared.jobs[0]?.id).toBe("job-1");
    expect(prepared.jobs[0]?.fitScore).toBeGreaterThan(prepared.jobs[prepared.jobs.length - 1]?.fitScore ?? -1);
    const scores = prepared.jobs.map((job) => job.fitScore);
    const defined = scores.filter((score): score is number => score != null);
    expect([...defined].sort((a, b) => b - a)).toEqual(defined);
  });

  it("keeps recency order when there is no CV to score", () => {
    const jobs = [
      { id: "new", postedAt: new Date("2026-12-08T02:00:00Z"), description: "Python " + "work ".repeat(40) },
      { id: "old", postedAt: new Date("2026-12-07T12:00:00Z"), description: "Python " + "work ".repeat(40) },
    ];
    const prepared = prepareAlertJobs(jobs, null);
    expect(prepared.ranked).toBe(false);
    expect(prepared.jobs.map((job) => job.id)).toEqual(["new", "old"]);
    expect(prepared.jobs.every((job) => job.fitScore == null)).toBe(true);
  });
});

describe("skillsForSavedCv", () => {
  it("does not read CV text off the resume", () => {
    const result = skillsForSavedCv({
      headline: "Backend engineer",
      resumes: [{
        skills: [{ skillName: "Python" }],
        parsedText: CV_MARKER,
      } as { skills: { skillName: string }[] }],
    });
    expect(result).toEqual({ hasCv: true, skills: expect.arrayContaining(["Python"]) });
    expect(JSON.stringify(result)).not.toContain("UNIQUE_CV_MARKER");
    expect(skillsForSavedCv({ resumes: [] })).toEqual({ hasCv: false, skills: null });
  });
});

describe("alertNote", () => {
  it("explains a ranked alert, a missing CV, and an advert that is too thin to score", () => {
    expect(alertNote({ hasCv: true, skills: ["Python"], ranked: true })).toBe(ALERT_RANKED_NOTE);
    expect(alertNote({ hasCv: false, skills: null, ranked: false })).toBe(ALERT_ADD_CV_NOTE);
    expect(alertNote({ hasCv: true, skills: ["Python"], ranked: false })).toBe(ALERT_NO_DETAIL_NOTE);
    expect(alertNote({ hasCv: true, skills: null, ranked: false })).toBeNull();
  });
});

describe("buildAlertSms", () => {
  const alertsUrl = "https://careeros.live/alerts";

  it("keeps the previous SMS when there is no score", () => {
    expect(buildAlertSms({
      count: 2,
      query: "backend engineer",
      title: "Backend Engineer",
      company: "Northwind Support",
      fitScore: null,
      missingSkill: "Excel",
      alertsUrl,
    })).toBe(
      'CareerOS: 2 new jobs for "backend engineer". Top match: Backend Engineer at Northwind Support +1 more. https://careeros.live/alerts',
    );
  });

  it("adds the best fit and the gap only while the message stays within one segment", () => {
    const message = buildAlertSms({
      count: 2,
      query: "backend engineer",
      title: "Backend Engineer",
      company: "Ada Labs",
      fitScore: 100,
      missingSkill: null,
      alertsUrl,
    });
    expect(message.length).toBeLessThanOrEqual(ALERT_SMS_MAX_CHARS);
    expect(message).toContain("Best fit 100%: Backend Engineer at Ada Labs");
    expect(message).not.toContain("Missing:");

    const withGap = buildAlertSms({
      count: 2,
      query: "backend engineer",
      title: "Backend Engineer",
      company: "Northwind Support",
      fitScore: 25,
      missingSkill: "Microsoft Office",
      alertsUrl,
    });
    expect(withGap.length).toBeLessThanOrEqual(ALERT_SMS_MAX_CHARS);
    expect(withGap).toContain("Best fit 25%");
    expect(withGap).toContain("Missing: Microsoft Office");
  });

  it("drops the gap, then shortens the title, before giving up on a score", () => {
    const longTitle = "Senior Backend Engineer for Platform Reliability and Internal Tools";
    const dropped = buildAlertSms({
      count: 1,
      query: "backend engineer",
      title: longTitle,
      company: "Very Long Company Name Holdings",
      fitScore: 82,
      missingSkill: "Kubernetes",
      alertsUrl,
    });
    expect(dropped.length).toBeLessThanOrEqual(ALERT_SMS_MAX_CHARS);
    expect(dropped).toContain("Best fit 82%");
    expect(dropped).not.toContain(longTitle);
    expect(dropped).not.toContain("Missing:");

    const hugeInput = {
      count: 4,
      query: "x".repeat(120),
      title: "y".repeat(80),
      company: "z".repeat(80),
      fitScore: 82,
      missingSkill: "Kubernetes",
      alertsUrl,
    };
    const huge = buildAlertSms(hugeInput);
    expect(huge).toBe(buildAlertSms({ ...hugeInput, fitScore: null, missingSkill: null }));
    expect(huge).not.toContain("Best fit");
    expect(huge).not.toContain(CV_MARKER);
  });
});
