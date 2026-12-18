/**
 * A prepared application pack lives in this browser tab only, under a key
 * for that job. It is not written to the Resume or CoverLetter tables,
 * and it is not kept in storage that survives closing the browser.
 * It is not put in the page address, logs, analytics, or error reports.
 * Discard and sign-out delete it. Closing the tab deletes it too.
 */

import {
  readStructuredCv,
  type PackPieceResult,
  type PackQuota,
  type PackStructuredCv,
} from "@/lib/application-pack";

export const APPLICATION_PACK_STORAGE_PREFIX = "careeros_application_pack_v1:";

const TEXT_MAX = 100_000;
const MESSAGE_MAX = 2_000;
const RAW_MAX = 300_000;
const JOB_ID_MAX = 200;

const PIECE_RESULTS = new Set<PackPieceResult>([
  "ready",
  "premium_required",
  "missing_cv",
  "missing_job",
  "failed",
  "quota",
  "unavailable",
]);

export interface ApplicationPackStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  key(index: number): string | null;
  readonly length: number;
}

export interface StoredApplicationPack {
  phase: "review" | "approved";
  cvBody: string;
  cvBaseline: string;
  structured: PackStructuredCv | null;
  letter: string;
  cvMessage: string | null;
  letterMessage: string | null;
  results: {
    cv: PackPieceResult;
    letter: PackPieceResult;
    quota: PackQuota;
  };
}

export function applicationPackStorageKey(jobId: string): string | null {
  const id = jobId.trim();
  if (!id || id.length > JOB_ID_MAX || /[\u0000-\u001f\u007f]/.test(id)) return null;
  return `${APPLICATION_PACK_STORAGE_PREFIX}${encodeURIComponent(id)}`;
}

function isPiece(value: unknown): value is PackPieceResult {
  return typeof value === "string" && PIECE_RESULTS.has(value as PackPieceResult);
}

function textField(value: unknown, max: number): string | null {
  if (typeof value !== "string" || value.length > max) return null;
  return value;
}

function messageField(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > MESSAGE_MAX) return undefined;
  return value;
}

function serialize(pack: StoredApplicationPack): Record<string, unknown> | null {
  if (pack.phase !== "review" && pack.phase !== "approved") return null;
  const cvText = textField(pack.cvBody, TEXT_MAX);
  const cvBaseline = textField(pack.cvBaseline, TEXT_MAX);
  const coverLetter = textField(pack.letter, TEXT_MAX);
  const cvMessage = messageField(pack.cvMessage);
  const letterMessage = messageField(pack.letterMessage);
  if (
    cvText === null
    || cvBaseline === null
    || coverLetter === null
    || cvMessage === undefined
    || letterMessage === undefined
    || !isPiece(pack.results.cv)
    || !isPiece(pack.results.letter)
    || (pack.results.quota !== "premium_unlimited" && pack.results.quota !== "free_credit")
  ) {
    return null;
  }
  const structuredCv = pack.structured ? readStructuredCv(pack.structured) : null;
  if (pack.structured && !structuredCv) return null;
  return {
    v: 1,
    phase: pack.phase,
    cvText,
    cvBaseline,
    structuredCv,
    coverLetter,
    cvMessage,
    letterMessage,
    cvStatus: pack.results.cv,
    letterStatus: pack.results.letter,
    quota: pack.results.quota,
  };
}

function parseStored(value: unknown): StoredApplicationPack | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.v !== 1) return null;
  if (record.phase !== "review" && record.phase !== "approved") return null;
  const cvBody = textField(record.cvText, TEXT_MAX);
  const cvBaseline = textField(record.cvBaseline, TEXT_MAX);
  const letter = textField(record.coverLetter, TEXT_MAX);
  const cvMessage = messageField(record.cvMessage);
  const letterMessage = messageField(record.letterMessage);
  if (
    cvBody === null
    || cvBaseline === null
    || letter === null
    || cvMessage === undefined
    || letterMessage === undefined
    || !isPiece(record.cvStatus)
    || !isPiece(record.letterStatus)
    || (record.quota !== "premium_unlimited" && record.quota !== "free_credit")
  ) {
    return null;
  }
  return {
    phase: record.phase,
    cvBody,
    cvBaseline,
    structured: record.structuredCv == null ? null : readStructuredCv(record.structuredCv),
    letter,
    cvMessage,
    letterMessage,
    results: {
      cv: record.cvStatus,
      letter: record.letterStatus,
      quota: record.quota,
    },
  };
}

export function writeApplicationPackSession(
  storage: ApplicationPackStorage,
  jobId: string,
  pack: StoredApplicationPack,
): boolean {
  const key = applicationPackStorageKey(jobId);
  const record = key ? serialize(pack) : null;
  if (!key || !record) return false;
  const raw = JSON.stringify(record);
  if (raw.length > RAW_MAX) return false;
  storage.setItem(key, raw);
  return true;
}

export function readApplicationPackSession(
  storage: ApplicationPackStorage,
  jobId: string,
): StoredApplicationPack | null {
  const key = applicationPackStorageKey(jobId);
  if (!key) return null;
  const raw = storage.getItem(key);
  if (!raw) return null;
  if (raw.length > RAW_MAX) {
    storage.removeItem(key);
    return null;
  }
  try {
    const pack = parseStored(JSON.parse(raw) as unknown);
    if (!pack) {
      storage.removeItem(key);
      return null;
    }
    const canonical = JSON.stringify(serialize(pack));
    if (canonical !== raw) {
      try { storage.setItem(key, canonical); } catch { /* the in-memory copy is still usable */ }
    }
    return pack;
  } catch {
    storage.removeItem(key);
    return null;
  }
}

export function clearApplicationPackSession(storage: ApplicationPackStorage, jobId: string) {
  const key = applicationPackStorageKey(jobId);
  if (key) storage.removeItem(key);
}

export function clearAllApplicationPackSessions(storage: ApplicationPackStorage) {
  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key?.startsWith(APPLICATION_PACK_STORAGE_PREFIX)) keys.push(key);
  }
  for (const key of keys) storage.removeItem(key);
}
