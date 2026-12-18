import { describe, expect, it } from "vitest";
import { collectFitSkills, scoreKeywordFit, verdictForKeywordScore } from "./keyword-fit";

const CV_MARKER = "UNIQUE_CV_MARKER the pasted CV body";

describe("scoreKeywordFit", () => {
  it("scores the share of advert skills the CV shows, and names the first gap", () => {
    const fit = scoreKeywordFit(
      ["Python", "SQL", "Docker"],
      "Build services with Python and Docker. Write SQL queries for reporting tables. Maintain internal tools with the team.",
    );
    expect(fit.unscored).toBe(false);
    expect(fit.matched).toEqual(["Python", "SQL", "Docker"]);
    expect(fit.missing).toEqual([]);
    expect(fit.score).toBe(100);
    expect(fit.verdict).toBe("Strong Match");
  });

  it("does not let Java claim JavaScript, and ignores soft skills when hard skills exist", () => {
    const text = "Looking for a JavaScript developer with React experience. Excellent communication and teamwork required for this product team.";
    const java = scoreKeywordFit(["Java"], text);
    expect(java.matched).toEqual([]);
    expect(java.missing).toContain("JavaScript");
    expect(java.missing).not.toContain("Communication");
    expect(java.score).toBe(0);
    expect(java.verdict).toBe(verdictForKeywordScore(0));

    const script = scoreKeywordFit(["JavaScript", "React"], text);
    expect(script.matched).toEqual(["JavaScript", "React"]);
    expect(script.score).toBe(100);
  });

  it("counts soft skills only when the advert has no hard skills", () => {
    const text = "We want excellent communication, teamwork, and time management throughout the role and across every stakeholder meeting.";
    const fit = scoreKeywordFit(["Communication", "Teamwork", "Time Management"], text);
    expect(fit.unscored).toBe(false);
    expect(fit.score).toBe(100);
    expect(fit.matched).toEqual(["Communication", "Time Management", "Teamwork"]);
  });

  it("uses the 50 placeholder when the advert has no extractable skills", () => {
    const fit = scoreKeywordFit(
      ["Python"],
      "Join a growing team and help the business move faster across several markets this quarter.",
    );
    expect(fit.unscored).toBe(true);
    expect(fit.score).toBe(50);
    expect(fit.matched).toEqual([]);
    expect(fit.missing).toEqual([]);
  });
});

describe("collectFitSkills", () => {
  it("unions profile skills with canonical resume labels and drops CV text", () => {
    const skills = collectFitSkills({
      headline: "Backend engineer who uses Kubernetes",
      experience: "Mid",
      desiredRole: "Backend Engineer",
      resumeSkills: ["React and Next.js", "and Python", CV_MARKER],
    });
    expect(skills).toEqual(expect.arrayContaining(["Kubernetes", "React", "Python"]));
    expect(skills.join(" ")).not.toContain("UNIQUE_CV_MARKER");
  });
});
