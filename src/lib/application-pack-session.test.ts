import { describe, expect, it } from "vitest";
import {
  APPLICATION_PACK_STORAGE_PREFIX,
  applicationPackStorageKey,
  clearAllApplicationPackSessions,
  clearApplicationPackSession,
  readApplicationPackSession,
  writeApplicationPackSession,
  type StoredApplicationPack,
} from "./application-pack-session";

const CV_MARKER = "FICTIONAL_CV_MARKER Ama keeps the Saturday market stall books";
const LETTER_MARKER = "FICTIONAL_LETTER_MARKER Ama would like the Saturday stall lead role";
const ADVERT_MARKER = "FICTIONAL_ADVERT_MARKER Saturday stock counts in Osu";

function testStorage() {
  const entries = new Map<string, string>();
  return {
    get length() { return entries.size; },
    key: (index: number) => [...entries.keys()][index] ?? null,
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => void entries.set(key, value),
    removeItem: (key: string) => void entries.delete(key),
  };
}

function pack(overrides: Partial<StoredApplicationPack> = {}): StoredApplicationPack {
  return {
    phase: "review",
    cvBody: CV_MARKER,
    cvBaseline: CV_MARKER,
    structured: {
      name: "Ama Mensah",
      experience: [{ title: "Stall lead", company: "Osu Saturday Market", bullets: ["Counted stock"] }],
    },
    letter: LETTER_MARKER,
    cvMessage: null,
    letterMessage: null,
    results: { cv: "ready", letter: "ready", quota: "premium_unlimited" },
    ...overrides,
  };
}

describe("application pack session", () => {
  it("restores a prepared pack for the same job in the same tab", () => {
    const storage = testStorage();
    const draft = pack();
    expect(writeApplicationPackSession(storage, "jobicy-150137", draft)).toBe(true);

    const key = applicationPackStorageKey("jobicy-150137");
    expect(key).toBe(`${APPLICATION_PACK_STORAGE_PREFIX}${encodeURIComponent("jobicy-150137")}`);
    expect(key).not.toContain(CV_MARKER);
    expect(key).not.toContain(ADVERT_MARKER);

    expect(readApplicationPackSession(storage, "jobicy-150137")).toEqual(draft);
    expect(readApplicationPackSession(storage, "jobberman-88")).toBeNull();

    const stored = JSON.parse(storage.getItem(key!)!);
    expect(stored.cvText).toBe(CV_MARKER);
    expect(stored.coverLetter).toBe(LETTER_MARKER);
    expect(stored.jobDescription).toBeUndefined();
    expect(stored.jobText).toBeUndefined();
    expect(JSON.stringify(stored)).not.toContain(ADVERT_MARKER);
    expect(Object.keys(stored).sort()).toEqual([
      "coverLetter",
      "cvBaseline",
      "cvMessage",
      "cvStatus",
      "cvText",
      "letterMessage",
      "letterStatus",
      "phase",
      "quota",
      "structuredCv",
      "v",
    ]);
  });

  it("keeps an edited draft and an approved free-account letter", () => {
    const storage = testStorage();
    const edited = pack({ cvBody: `${CV_MARKER}\nEdited the Saturday line.`, phase: "review" });
    writeApplicationPackSession(storage, "jobicy-150137", edited);
    expect(readApplicationPackSession(storage, "jobicy-150137")).toEqual(edited);

    const free = pack({
      phase: "approved",
      cvBody: "",
      cvBaseline: "",
      structured: null,
      cvMessage: "A CV tailored to this job is Premium. The cover letter in this pack is the free part.",
      results: { cv: "premium_required", letter: "ready", quota: "free_credit" },
    });
    writeApplicationPackSession(storage, "jobberman-88", free);
    expect(readApplicationPackSession(storage, "jobberman-88")).toEqual(free);
    expect(readApplicationPackSession(storage, "jobicy-150137")?.cvBody).toContain("Edited the Saturday line.");
  });

  it("drops the advert if a stored copy picked it up, and deletes a broken copy", () => {
    const storage = testStorage();
    const key = applicationPackStorageKey("jobicy-150137")!;
    storage.setItem(key, JSON.stringify({
      v: 1,
      phase: "review",
      cvText: CV_MARKER,
      cvBaseline: CV_MARKER,
      structuredCv: null,
      coverLetter: LETTER_MARKER,
      cvMessage: null,
      letterMessage: null,
      cvStatus: "ready",
      letterStatus: "ready",
      quota: "premium_unlimited",
      jobDescription: ADVERT_MARKER,
      jobText: ADVERT_MARKER,
    }));

    const restored = readApplicationPackSession(storage, "jobicy-150137");
    expect(restored?.letter).toBe(LETTER_MARKER);
    expect(JSON.stringify(restored)).not.toContain(ADVERT_MARKER);
    expect(storage.getItem(key)).not.toContain(ADVERT_MARKER);

    storage.setItem(key, "{");
    expect(readApplicationPackSession(storage, "jobicy-150137")).toBeNull();
    expect(storage.getItem(key)).toBeNull();

    storage.setItem(key, JSON.stringify({ v: 2, cvText: CV_MARKER, coverLetter: LETTER_MARKER }));
    expect(readApplicationPackSession(storage, "jobicy-150137")).toBeNull();
    expect(storage.getItem(key)).toBeNull();
  });

  it("clears one job on discard and every pack on sign-out", () => {
    const storage = testStorage();
    writeApplicationPackSession(storage, "jobicy-150137", pack());
    writeApplicationPackSession(storage, "jobberman-88", pack({ letter: "Another fictional letter." }));
    storage.setItem("careeros_fit_handoff_v1", "leave-this-key");

    clearApplicationPackSession(storage, "jobicy-150137");
    expect(readApplicationPackSession(storage, "jobicy-150137")).toBeNull();
    expect(readApplicationPackSession(storage, "jobberman-88")?.letter).toBe("Another fictional letter.");

    clearAllApplicationPackSessions(storage);
    expect(readApplicationPackSession(storage, "jobberman-88")).toBeNull();
    expect(storage.getItem("careeros_fit_handoff_v1")).toBe("leave-this-key");
    expect(storage.length).toBe(1);
  });

  it("refuses a missing job id or a draft that is too large to keep", () => {
    const storage = testStorage();
    expect(writeApplicationPackSession(storage, "  ", pack())).toBe(false);
    expect(writeApplicationPackSession(storage, "jobicy-150137", pack({ cvBody: "x".repeat(100_001) }))).toBe(false);
    expect(storage.length).toBe(0);
    expect(applicationPackStorageKey("bad\nid")).toBeNull();
  });
});
