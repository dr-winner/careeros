import { decodeHtmlEntities } from "./jobs-utils";
import {
  collectFitSkills,
  MIN_KEYWORD_FIT_CHARS,
  scoreKeywordFit,
} from "./keyword-fit";

// The email lists 5 jobs. Score a few more of the newest matches so a
// slightly older, better fit can move up, then stop. Dictionary only.
export const ALERT_SCORE_CAP = 15;
export const ALERT_LIST_CAP = 5;
export const ALERT_SMS_MAX_CHARS = 160;

export const ALERT_RANKED_NOTE =
  "Ranked by how your saved skills cover each advert. Open a job for the full analysis.";
export const ALERT_ADD_CV_NOTE =
  "Add your CV and the next alert will show how well each job fits.";
export const ALERT_NO_DETAIL_NOTE =
  "These adverts didn't include enough detail to score against your CV.";

export type AlertFitFields = {
  fitScore: number | null;
  fitVerdict: string | null;
  missingSkill: string | null;
};

const EMPTY_FIT: AlertFitFields = {
  fitScore: null,
  fitVerdict: null,
  missingSkill: null,
};

export function plainJobText(value: unknown): string {
  if (typeof value !== "string") return "";
  return decodeHtmlEntities(value)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 8000);
}

export function skillsForSavedCv(user: {
  headline?: string | null;
  experience?: string | null;
  desiredRole?: string | null;
  resumes?: { skills?: { skillName: string }[] }[] | null;
}): { hasCv: boolean; skills: string[] | null } {
  const resume = user.resumes?.[0];
  if (!resume) return { hasCv: false, skills: null };
  const skills = collectFitSkills({
    headline: user.headline,
    experience: user.experience,
    desiredRole: user.desiredRole,
    resumeSkills: (resume.skills ?? []).map((skill) => skill.skillName),
  });
  return { hasCv: true, skills: skills.length > 0 ? skills : null };
}

export function scoreAlertJob(
  skills: string[],
  description: string | null | undefined,
): AlertFitFields {
  const text = plainJobText(description);
  if (text.length < MIN_KEYWORD_FIT_CHARS) return EMPTY_FIT;
  const fit = scoreKeywordFit(skills, text);
  if (fit.unscored) return EMPTY_FIT;
  return {
    fitScore: fit.score,
    fitVerdict: fit.verdict,
    missingSkill: fit.missing[0] ?? null,
  };
}

export function prepareAlertJobs<T extends { postedAt: Date; description?: string | null }>(
  jobsNewestFirst: T[],
  skills: string[] | null,
): { jobs: Array<T & AlertFitFields>; total: number; ranked: boolean } {
  const total = jobsNewestFirst.length;
  const enabled = !!skills?.length;
  const window = enabled ? jobsNewestFirst.slice(0, ALERT_SCORE_CAP) : jobsNewestFirst;
  const scored = window.map((job) => ({
    ...job,
    ...(enabled ? scoreAlertJob(skills, job.description) : EMPTY_FIT),
  }));
  const ranked = enabled && scored.some((job) => job.fitScore != null);
  if (!ranked) return { jobs: scored, total, ranked: false };
  scored.sort((a, b) => {
    if (a.fitScore == null && b.fitScore == null) return b.postedAt.getTime() - a.postedAt.getTime();
    if (a.fitScore == null) return 1;
    if (b.fitScore == null) return -1;
    if (a.fitScore !== b.fitScore) return b.fitScore - a.fitScore;
    return b.postedAt.getTime() - a.postedAt.getTime();
  });
  return { jobs: scored, total, ranked: true };
}

export function alertNote(input: {
  hasCv: boolean;
  skills: string[] | null;
  ranked: boolean;
}): string | null {
  if (input.ranked) return ALERT_RANKED_NOTE;
  if (!input.hasCv) return ALERT_ADD_CV_NOTE;
  if (input.skills?.length) return ALERT_NO_DETAIL_NOTE;
  return null;
}

function jobsWord(count: number): string {
  return count === 1 ? "job" : "jobs";
}

function clip(value: string, max: number): string {
  const flat = value.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  if (max <= 3) return flat.slice(0, Math.max(0, max));
  return `${flat.slice(0, max - 3).trimEnd()}...`;
}

// Unscored alerts keep the previous SMS. A score is added only while the
// message stays within one GSM-7 segment; otherwise the gap, then the title,
// is shortened, and if it still will not fit the previous SMS is sent.
export function buildAlertSms(input: {
  count: number;
  query: string;
  title: string;
  company: string;
  fitScore: number | null;
  missingSkill: string | null;
  alertsUrl: string;
}): string {
  const noun = jobsWord(input.count);
  const others = Math.max(0, input.count - 1);
  const legacy =
    `CareerOS: ${input.count} new ${noun} for "${input.query}". ` +
    `Top match: ${input.title} at ${input.company}` +
    (others > 0 ? ` +${others} more` : "") +
    `. ${input.alertsUrl}`;

  if (input.fitScore == null) return legacy;

  const scored = (title: string, company: string, gap: string | null) =>
    `CareerOS: ${input.count} new ${noun} for "${input.query}". ` +
    `Best fit ${input.fitScore}%: ${title} at ${company}` +
    (gap ? `. Missing: ${gap}` : "") +
    `. ${input.alertsUrl}`;

  const title = input.title.replace(/\s+/g, " ").trim();
  const company = input.company.replace(/\s+/g, " ").trim();
  const gap = input.missingSkill?.replace(/\s+/g, " ").trim() || null;
  const full = scored(title, company, gap);
  if (full.length <= ALERT_SMS_MAX_CHARS) return full;
  const noGap = scored(title, company, null);
  if (noGap.length <= ALERT_SMS_MAX_CHARS) return noGap;

  const prefix = `CareerOS: ${input.count} new ${noun} for "${input.query}". Best fit ${input.fitScore}%: `;
  const suffix = `. ${input.alertsUrl}`;
  const budget = ALERT_SMS_MAX_CHARS - prefix.length - suffix.length;
  if (budget < 8) return legacy;
  const titleBudget = Math.max(4, Math.floor((budget - 4) * 0.65));
  const companyBudget = budget - 4 - titleBudget;
  if (companyBudget < 3) return legacy;
  const compact = scored(clip(title, titleBudget), clip(company, companyBudget), null);
  return compact.length <= ALERT_SMS_MAX_CHARS ? compact : legacy;
}
