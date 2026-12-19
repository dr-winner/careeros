import { suggestAlertFromAdvert } from "./fit-alert-suggestion";
import { FIT_PREVIEW_TTL_MS } from "./fit-journey";

// The score summary stays in careeros_fit_summary_v1 and never holds the
// paste. This key is written only after the visitor chooses an account.
export const FIT_HANDOFF_KEY = "careeros_fit_handoff_v1";

const CV_MIN = 150;
const CV_MAX = 15000;
const JOB_MIN = 100;
const JOB_MAX = 8000;

export type FitHandoff = { cvText: string; jobText: string; expiresAt: number };
type HandoffStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type StoredHandoff = FitHandoff & { owner?: string };

function inBounds(value: unknown, min: number, max: number, allowEmpty: boolean): value is string {
  if (typeof value !== "string") return false;
  if (value.length === 0) return allowEmpty;
  return value.length >= min && value.length <= max;
}

export function saveFitHandoff(storage: HandoffStorage, cvText: string, jobText: string, now = Date.now()): boolean {
  const cv = cvText.trim();
  const job = jobText.trim();
  if (cv.length < CV_MIN || cv.length > CV_MAX || job.length < JOB_MIN || job.length > JOB_MAX) return false;
  const payload: StoredHandoff = { cvText: cv, jobText: job, expiresAt: now + FIT_PREVIEW_TTL_MS };
  storage.setItem(FIT_HANDOFF_KEY, JSON.stringify(payload));
  return true;
}

export function clearFitHandoff(storage: HandoffStorage) {
  storage.removeItem(FIT_HANDOFF_KEY);
}

export function readFitHandoff(storage: HandoffStorage, now = Date.now(), accountId?: string): FitHandoff | null {
  const raw = storage.getItem(FIT_HANDOFF_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredHandoff>;
    const { cvText, jobText, expiresAt, owner } = parsed;
    const expiryOk = typeof expiresAt === "number" && Number.isFinite(expiresAt) &&
      expiresAt > now && expiresAt <= now + FIT_PREVIEW_TTL_MS;
    const textsOk = inBounds(cvText, CV_MIN, CV_MAX, true) && inBounds(jobText, JOB_MIN, JOB_MAX, true);
    const hasText = (cvText?.length ?? 0) > 0 || (jobText?.length ?? 0) > 0;
    const ownerOk = owner === undefined || (typeof owner === "string" && owner.length > 0 && owner.length <= 128);
    if (!expiryOk || !textsOk || !hasText || !ownerOk || cvText === undefined || jobText === undefined || expiresAt === undefined) {
      storage.removeItem(FIT_HANDOFF_KEY);
      return null;
    }
    if (accountId && owner !== undefined && owner !== accountId) {
      storage.removeItem(FIT_HANDOFF_KEY);
      return null;
    }
    if (accountId && owner === undefined) {
      storage.setItem(FIT_HANDOFF_KEY, JSON.stringify({ cvText, jobText, expiresAt, owner: accountId }));
    }
    return { cvText, jobText, expiresAt };
  } catch {
    storage.removeItem(FIT_HANDOFF_KEY);
    return null;
  }
}

export function hasFitHandoff(storage: HandoffStorage, now = Date.now()): boolean {
  return readFitHandoff(storage, now) !== null;
}

export function dropFitHandoffText(
  storage: HandoffStorage,
  part: "cv" | "job",
  now = Date.now(),
  accountId?: string,
): FitHandoff | null {
  const current = readFitHandoff(storage, now, accountId);
  if (!current) return null;
  let owner: string | undefined;
  try {
    const raw = storage.getItem(FIT_HANDOFF_KEY);
    const parsed = raw ? JSON.parse(raw) as { owner?: unknown } : {};
    owner = typeof parsed.owner === "string" ? parsed.owner : undefined;
  } catch {
    owner = undefined;
  }
  const next: StoredHandoff = {
    cvText: part === "cv" ? "" : current.cvText,
    jobText: part === "job" ? "" : current.jobText,
    expiresAt: current.expiresAt,
  };
  if (owner) next.owner = owner;
  if (!next.cvText && !next.jobText) {
    storage.removeItem(FIT_HANDOFF_KEY);
    return null;
  }
  storage.setItem(FIT_HANDOFF_KEY, JSON.stringify(next));
  return { cvText: next.cvText, jobText: next.jobText, expiresAt: next.expiresAt };
}

export function signUpRedirect(hasHandoff: boolean): "/dashboard" | "/guided-onboarding" {
  return hasHandoff ? "/dashboard" : "/guided-onboarding";
}

export function signInRedirect(hasHandoff: boolean): "/dashboard" | undefined {
  return hasHandoff ? "/dashboard" : undefined;
}

export type FitAuthBannerState = {
  hasCv: boolean;
  hasJob: boolean;
  roleTitle: string | null;
};

export type FitAuthBannerCopy = {
  heading: string;
  body: string;
  privacy: string;
};

/** Banner state for the auth pages. Uses readFitHandoff so expiry stays in one place. Never returns CV text. */
export function fitAuthBannerState(storage: HandoffStorage, now = Date.now()): FitAuthBannerState | null {
  const handoff = readFitHandoff(storage, now);
  if (!handoff) return null;
  const hasCv = handoff.cvText.trim().length > 0;
  const hasJob = handoff.jobText.trim().length > 0;
  if (!hasCv && !hasJob) return null;
  const roleTitle = hasJob ? (suggestAlertFromAdvert(handoff.jobText)?.searchQuery ?? null) : null;
  return { hasCv, hasJob, roleTitle };
}

export function fitAuthBannerCopy(state: FitAuthBannerState): FitAuthBannerCopy {
  const role = state.roleTitle?.trim() || "";
  let body: string;
  if (state.hasCv && state.hasJob) {
    body = role
      ? `Your CV and the ${role} advert from this fit check are ready in this tab. You can save them right after you finish.`
      : "Your CV and job advert from this fit check are ready in this tab. You can save them right after you finish.";
  } else if (state.hasCv) {
    body = "Your CV from this fit check is ready in this tab. You can save it right after you finish.";
  } else {
    body = role
      ? `The ${role} advert from this fit check is ready in this tab. You can save it right after you finish.`
      : "The job advert from this fit check is ready in this tab. You can save it right after you finish.";
  }
  return {
    heading: "Your fit check is still here",
    body,
    privacy: "This stays in this browser tab only. It is not saved unless you finish and save it.",
  };
}
