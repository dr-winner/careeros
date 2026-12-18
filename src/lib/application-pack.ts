/**
 * One review step for a job the user is already looking at.
 * The CV rewrite and the cover letter stay on their existing routes.
 * Approving a pack never submits an application, contacts an employer,
 * or writes the drafts to the Resume or CoverLetter tables.
 * The job page may keep a prepared pack in this tab's session storage
 * until the user discards it, signs out, or closes the tab.
 * persistsDocuments means the Resume and CoverLetter tables.
 * Tab session storage is a separate copy and is not that write.
 */

export const STRONG_MATCH_MIN_SCORE = 80;

export const PACK_REVIEW_ACTIONS = ["read", "edit", "approve", "discard"] as const;

export const PACK_GENERATOR_PATHS = ["/api/cv-regenerate", "/api/ai/cover-letter"] as const;

export const PACK_EFFECTS = {
  submitsApplication: false,
  contactsEmployer: false,
  persistsDocuments: false,
} as const;

export type PackQuota = "premium_unlimited" | "free_credit";

export type PackPieceResult =
  | "ready"
  | "premium_required"
  | "missing_cv"
  | "missing_job"
  | "failed"
  | "quota"
  | "unavailable";

export interface PackCvRewrite {
  cvText: string;
  role: string;
}

export interface PackCoverLetterRequest {
  jobTitle: string;
  companyName: string;
  jobDescription: string | null;
  recipientName: null;
}

export interface ApplicationPackPlan {
  cv: {
    status: "ready" | "premium_required" | "missing_cv";
    rewrite: PackCvRewrite | null;
  };
  coverLetter: {
    status: "ready" | "missing_job";
    quota: PackQuota;
    request: PackCoverLetterRequest | null;
  };
  effects: typeof PACK_EFFECTS;
  reviewActions: typeof PACK_REVIEW_ACTIONS;
}

export interface ApplicationPackInput {
  isPremium: boolean;
  cvText?: string | null;
  jobTitle?: string | null;
  companyName?: string | null;
  jobDescription?: string | null;
}

export interface SavedResumeRef {
  isPrimary?: boolean;
  parsedText?: string | null;
}

function trimmed(value: string | null | undefined): string {
  return value?.trim() ?? "";
}

/** Same cutoff as the job page "Strong Match" verdict. */
export function isStrongMatch(fitScore: number | null | undefined): boolean {
  return typeof fitScore === "number" && Number.isFinite(fitScore) && fitScore >= STRONG_MATCH_MIN_SCORE;
}

const PREMIUM_PACK_INTRO = "One action prepares a CV tailored to this job and a cover letter. Read both, edit them, then approve or discard them.";
const FREE_PACK_INTRO = "One action prepares a cover letter for this job. The tailored CV is Premium. Read the letter, edit it, then approve or discard it.";
const UNKNOWN_PLAN_PACK_INTRO = "One action prepares what your plan includes for this job. Read it, edit it, then approve or discard it.";

/** Intro copy for the account that is actually signed in. */
export function applicationPackIntro(input: {
  isPremium: boolean;
  premiumLoaded: boolean;
  strong: boolean;
}): string {
  const lead = input.strong ? "This is a strong match. " : "";
  if (!input.premiumLoaded) return `${lead}${UNKNOWN_PLAN_PACK_INTRO}`;
  return `${lead}${input.isPremium ? PREMIUM_PACK_INTRO : FREE_PACK_INTRO}`;
}

/** Primary saved CV, otherwise the first returned. Matches the cover letter route. */
export function preferredCvText(resumes: SavedResumeRef[] | null | undefined): string {
  if (!resumes?.length) return "";
  const chosen = resumes.find((resume) => resume.isPrimary) ?? resumes[0];
  return chosen?.parsedText?.trim() ?? "";
}

export function assembleApplicationPack(input: ApplicationPackInput): ApplicationPackPlan {
  const jobTitle = trimmed(input.jobTitle);
  const companyName = trimmed(input.companyName);
  const description = trimmed(input.jobDescription);
  const cvText = trimmed(input.cvText);
  const quota: PackQuota = input.isPremium ? "premium_unlimited" : "free_credit";

  const cv = !input.isPremium
    ? { status: "premium_required" as const, rewrite: null }
    : cvText
      ? { status: "ready" as const, rewrite: { cvText, role: jobTitle || "general job applications" } }
      : { status: "missing_cv" as const, rewrite: null };

  const coverLetter = jobTitle && companyName
    ? {
        status: "ready" as const,
        quota,
        request: {
          jobTitle,
          companyName,
          jobDescription: description || null,
          recipientName: null as null,
        },
      }
    : { status: "missing_job" as const, quota, request: null };

  return {
    cv,
    coverLetter,
    effects: PACK_EFFECTS,
    reviewActions: PACK_REVIEW_ACTIONS,
  };
}

export interface PackGeneratorCall {
  path: (typeof PACK_GENERATOR_PATHS)[number];
  body: PackCvRewrite | PackCoverLetterRequest;
}

/** The only network calls a pack is allowed to make. */
export function packGeneratorCalls(plan: Pick<ApplicationPackPlan, "cv" | "coverLetter">): PackGeneratorCall[] {
  const calls: PackGeneratorCall[] = [];
  if (plan.cv.status === "ready" && plan.cv.rewrite) {
    calls.push({ path: "/api/cv-regenerate", body: plan.cv.rewrite });
  }
  if (plan.coverLetter.status === "ready" && plan.coverLetter.request) {
    calls.push({ path: "/api/ai/cover-letter", body: plan.coverLetter.request });
  }
  return calls;
}

const ALLOWED_GENERATOR_PATHS = new Set<string>(PACK_GENERATOR_PATHS);

export function assertPackStaysOnDevice(plan: Omit<ApplicationPackPlan, "effects"> & {
  effects: {
    submitsApplication: boolean;
    contactsEmployer: boolean;
    persistsDocuments: boolean;
  };
}): void {
  if (
    plan.effects.submitsApplication !== false
    || plan.effects.contactsEmployer !== false
    || plan.effects.persistsDocuments !== false
  ) {
    throw new Error("application pack refused an outbound effect");
  }
  for (const call of packGeneratorCalls(plan)) {
    if (!ALLOWED_GENERATOR_PATHS.has(call.path)) {
      throw new Error("application pack refused an outbound effect");
    }
  }
}

export interface PackOutcome {
  decision: "approve" | "discard";
  submitted: false;
  contactedEmployer: false;
  persisted: false;
}

export function settleApplicationPack(decision: string): PackOutcome {
  if (decision !== "approve" && decision !== "discard") {
    throw new Error("application pack has no submit step");
  }
  return {
    decision,
    submitted: false,
    contactedEmployer: false,
    persisted: false,
  };
}

export function applicationPackAnalytics(input: {
  cv: PackPieceResult;
  letter: PackPieceResult;
  quota: PackQuota;
  outcome: "prepared" | "approved" | "discarded";
}): {
  cv_status: PackPieceResult;
  letter_status: PackPieceResult;
  letter_quota: PackQuota;
  outcome: "prepared" | "approved" | "discarded";
  submitted: false;
  contacted_employer: false;
} {
  return {
    cv_status: input.cv,
    letter_status: input.letter,
    letter_quota: input.quota,
    outcome: input.outcome,
    submitted: false,
    contacted_employer: false,
  };
}

export interface PackStructuredCv {
  name: string;
  email?: string;
  phone?: string;
  location?: string;
  summary?: string;
  experience: Array<{
    title?: string;
    company?: string;
    duration?: string;
    bullets?: string[];
  }>;
  education?: Array<{
    degree?: string;
    institution?: string;
    year?: string;
  }>;
  skills?: string[];
  certifications?: string[];
}

export function readStructuredCv(value: unknown): PackStructuredCv | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (typeof record.name !== "string" || !record.name.trim()) return null;
  if (!Array.isArray(record.experience) || record.experience.length === 0) return null;
  return value as PackStructuredCv;
}

export function formatStructuredCv(cv: PackStructuredCv): string {
  const lines: string[] = [];
  const name = cv.name.trim();
  if (name) lines.push(name);
  const contact = [cv.email, cv.phone, cv.location].map((part) => part?.trim()).filter(Boolean).join(" · ");
  if (contact) lines.push(contact);
  const summary = cv.summary?.trim();
  if (summary) lines.push("", "Summary", summary);

  lines.push("", "Experience");
  for (const role of cv.experience) {
    const heading = [role.title, role.company].map((part) => part?.trim()).filter(Boolean).join(", ");
    if (heading) lines.push(heading);
    const duration = role.duration?.trim();
    if (duration) lines.push(duration);
    for (const bullet of role.bullets ?? []) {
      const text = bullet.trim();
      if (text) lines.push(`- ${text}`);
    }
  }

  if (cv.education?.length) {
    lines.push("", "Education");
    for (const item of cv.education) {
      const heading = [item.degree, item.institution, item.year].map((part) => part?.trim()).filter(Boolean).join(", ");
      if (heading) lines.push(heading);
    }
  }

  const skills = (cv.skills ?? []).map((skill) => skill.trim()).filter(Boolean);
  if (skills.length) lines.push("", "Skills", skills.join(", "));

  const certifications = (cv.certifications ?? []).map((item) => item.trim()).filter(Boolean);
  if (certifications.length) lines.push("", "Certifications", certifications.join(", "));

  return lines.join("\n").trim();
}
