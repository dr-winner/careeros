import { describe, expect, it } from "vitest";
import { clearLegacyFitPreview, compareCvCoverage, FIT_PREVIEW_KEY, FIT_PREVIEW_TTL_MS, readFitPreview, saveFitPreview } from "./fit-journey";

function testStorage() {
  const entries = new Map<string, string>();
  return {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => void entries.set(key, value),
    removeItem: (key: string) => void entries.delete(key),
  };
}

describe("guest fit carryover", () => {
  it("only saves bounded numerical data and removes legacy raw text", () => {
    const storage = testStorage();
    storage.setItem("careeros_preview", '{"cvText":"Fictional personal text"}');
    saveFitPreview(storage, 120.3, -2, 1000);
    clearLegacyFitPreview(storage);
    expect(storage.getItem("careeros_preview")).toBeNull();
    expect(JSON.parse(storage.getItem(FIT_PREVIEW_KEY)!)).toEqual({
      fitScore: 100, missingCount: 0, expiresAt: 1000 + FIT_PREVIEW_TTL_MS,
    });
  });

  it("allows the first signed-in account to claim the preview and expires it", () => {
    const storage = testStorage();
    saveFitPreview(storage, 72, 2, 1000);
    expect(readFitPreview(storage, 1001, "fictional-a")?.fitScore).toBe(72);
    expect(readFitPreview(storage, 1002, "fictional-b")).toBeNull();
    expect(readFitPreview(storage, 1003, "fictional-a")?.missingCount).toBe(2);
    expect(readFitPreview(storage, 1000 + FIT_PREVIEW_TTL_MS, "fictional-a")).toBeNull();
    expect(storage.getItem(FIT_PREVIEW_KEY)).toBeNull();
  });

  it("does not trust malformed scores or an arbitrarily extended expiry", () => {
    const storage = testStorage();
    storage.setItem(FIT_PREVIEW_KEY, '{"fitScore":42,"missingCount":1,"expiresAt":99999999}');
    expect(readFitPreview(storage, 10)).toBeNull();
    storage.setItem(FIT_PREVIEW_KEY, "{");
    expect(readFitPreview(storage, 10)).toBeNull();
  });
});

describe("compare CV versions", () => {
  it("compares the same set of skills and distinguishes gained/lost evidence", () => {
    const result = compareCvCoverage(
      "Build Python and SQL services. Experience with Kubernetes. Teamwork matters.",
      ["Python", "SQL"],
      ["python", "Kubernetes", "K8s"],
    );
    expect(result.signals).toEqual(expect.arrayContaining([
      { skill: "Python", first: true, second: true },
      { skill: "SQL", first: true, second: false },
      { skill: "Kubernetes", first: false, second: true },
    ]));
    expect(result).toMatchObject({ total: 3, firstCount: 2, secondCount: 2 });
  });

  it("returns no evidence for an advert with no detectable skills", () => {
    expect(compareCvCoverage("A vacancy is now open.", ["Python"], ["SQL"]))
      .toEqual({ signals: [], total: 0, firstCount: 0, secondCount: 0 });
  });
});
