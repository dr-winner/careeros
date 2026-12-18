import { SOFT_SKILLS, extractSkills, sanitizeSkillList } from "./skills";

// Same floor the signed-in job analysis uses before it will score an advert.
export const MIN_KEYWORD_FIT_CHARS = 80;

export function verdictForKeywordScore(score: number): string {
  if (score >= 80) return "Strong Match";
  if (score >= 60) return "Good Fit";
  if (score >= 40) return "Partial Match";
  return "Reach Position";
}

export type KeywordFit = {
  score: number;
  matched: string[];
  missing: string[];
  verdict: string;
  // True when the advert yielded no skills, so score is the 50 placeholder.
  unscored: boolean;
};

/**
 * Skill-overlap fit used by the signed-in job analysis before any model
 * write-up replaces the number. Exact canonical names only: a Java CV does
 * not match JavaScript. Soft skills count only when the advert has no hard
 * skills. Callers pass canonical skill names, not CV text.
 */
export function scoreKeywordFit(userSkills: string[], jobText: string): KeywordFit {
  const allJobSkills = extractSkills(jobText || "");
  const hardJobSkills = allJobSkills.filter((skill) => !SOFT_SKILLS.has(skill));
  const jobSkills = hardJobSkills.length > 0 ? hardJobSkills : allJobSkills;
  const userSkillSet = new Set(
    userSkills.map((skill) => skill.trim().toLowerCase()).filter((skill) => skill.length > 0),
  );
  const matched = jobSkills.filter((skill) => userSkillSet.has(skill.toLowerCase()));
  const missing = jobSkills.filter((skill) => !userSkillSet.has(skill.toLowerCase()));
  const score = jobSkills.length > 0
    ? Math.min(100, Math.round((matched.length / jobSkills.length) * 100))
    : 50;

  return {
    score,
    matched,
    missing,
    verdict: verdictForKeywordScore(score),
    unscored: jobSkills.length === 0,
  };
}

// Profile fields plus the primary resume's skill labels. Same inputs as the
// job-analysis keyword score. Does not read CV text.
export function collectFitSkills(input: {
  headline?: string | null;
  experience?: string | null;
  desiredRole?: string | null;
  resumeSkills?: string[] | null;
}): string[] {
  const profileSkills = extractSkills(
    [input.headline || "", input.experience || "", input.desiredRole || ""].join(" "),
  );
  // CV skills arrive as raw parser output ("React and Next.js", "and Python").
  // Map them onto the dictionary so they compare like-for-like with the advert.
  const resumeSkills = sanitizeSkillList(input.resumeSkills ?? []);
  return [...new Set([...profileSkills, ...resumeSkills])];
}
