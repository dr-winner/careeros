import { extractSkills, sanitizeSkillList, SOFT_SKILLS } from "./skills";

export const FIT_PREVIEW_KEY = "careeros_fit_summary_v1";
const LEGACY_KEY = "careeros_preview";
export const FIT_PREVIEW_TTL_MS = 30 * 60 * 1000;

export type FitPreviewSummary = { fitScore: number; missingCount: number; expiresAt: number };
type PreviewStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function clearLegacyFitPreview(storage: PreviewStorage) {
  storage.removeItem(LEGACY_KEY);
}

export function saveFitPreview(storage: PreviewStorage, fitScore: number, missingCount: number, now = Date.now()) {
  if (!Number.isFinite(fitScore) || !Number.isFinite(missingCount)) return;
  storage.setItem(FIT_PREVIEW_KEY, JSON.stringify({
    fitScore: Math.max(0, Math.min(100, Math.round(fitScore))),
    missingCount: Math.max(0, Math.min(15, Math.round(missingCount))),
    expiresAt: now + FIT_PREVIEW_TTL_MS,
  }));
}

export function readFitPreview(storage: PreviewStorage, now = Date.now(), accountId?: string): FitPreviewSummary | null {
  const raw = storage.getItem(FIT_PREVIEW_KEY);
  if (!raw) return null;
  try {
    const { fitScore, missingCount, expiresAt, owner } = JSON.parse(raw);
    if (Number.isInteger(fitScore) && fitScore >= 0 && fitScore <= 100 &&
        Number.isInteger(missingCount) && missingCount >= 0 && missingCount <= 15 &&
        Number.isFinite(expiresAt) && expiresAt > now && expiresAt <= now + FIT_PREVIEW_TTL_MS) {
      if (owner !== undefined && owner !== accountId) return null;
      const summary = { fitScore, missingCount, expiresAt };
      if (accountId && owner === undefined) {
        storage.setItem(FIT_PREVIEW_KEY, JSON.stringify({ ...summary, owner: accountId }));
      }
      return summary;
    }
  } catch { /* discard malformed or stale data */ }
  storage.removeItem(FIT_PREVIEW_KEY);
  return null;
}

export function compareCvCoverage(advert: string, firstSkills: string[], secondSkills: string[]) {
  const all = extractSkills(advert);
  const hard = all.filter((skill) => !SOFT_SKILLS.has(skill));
  const requirements = hard.length ? hard : all;
  const first = new Set(sanitizeSkillList(firstSkills).map((skill) => skill.toLowerCase()));
  const second = new Set(sanitizeSkillList(secondSkills).map((skill) => skill.toLowerCase()));
  const signals = requirements.map((skill) => ({
    skill, first: first.has(skill.toLowerCase()), second: second.has(skill.toLowerCase()),
  }));
  return {
    signals, total: signals.length,
    firstCount: signals.filter((row) => row.first).length,
    secondCount: signals.filter((row) => row.second).length,
  };
}
