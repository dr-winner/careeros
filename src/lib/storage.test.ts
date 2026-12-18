import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { del, get, put } from "@vercel/blob";
import { createClient } from "@supabase/supabase-js";
import { deleteResumeFile, parseResumeFile, readResumeFile, uploadResumeFile } from "./storage";

vi.mock("@vercel/blob", () => ({
  put: vi.fn(), get: vi.fn(), del: vi.fn(), BlobNotFoundError: class extends Error {},
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));

const key = "123e4567-e89b-42d3-a456-426614174000.pdf";
const blobUrl = `https://privatestorage.private.blob.vercel-storage.com/resumes/${key}`;
const bytes = Buffer.from("fake PDF");
const legacyBlob = "https://legacy123.public.blob.vercel-storage.com/123456-abc123-cv.pdf";
const legacySupabase = "https://example.supabase.co/storage/v1/object/public/resumes/123456-cv.pdf";

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("CV_PRIVATE_BLOB_READ_WRITE_TOKEN", undefined);
  vi.stubEnv("CV_PRIVATE_SUPABASE_BUCKET", undefined);
  vi.stubEnv("BLOB_READ_WRITE_TOKEN", undefined);
  vi.stubEnv("SUPABASE_URL", undefined);
  vi.stubEnv("SUPABASE_SERVICE_KEY", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("CV object storage", () => {
  it("will not fall back to the old public store when private storage is missing", async () => {
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "legacy");
    await expect(uploadResumeFile(key, bytes, "application/pdf")).rejects.toThrow("Private CV storage not configured");
    expect(put).not.toHaveBeenCalled();
  });

  it("uses only the private-store credential for a new Blob upload and read", async () => {
    vi.stubEnv("CV_PRIVATE_BLOB_READ_WRITE_TOKEN", "private");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "legacy");
    vi.mocked(put).mockResolvedValue({ url: blobUrl } as Awaited<ReturnType<typeof put>>);
    const stream = new ReadableStream<Uint8Array>();
    vi.mocked(get).mockResolvedValue({ statusCode: 200, stream } as Awaited<ReturnType<typeof get>>);

    await expect(uploadResumeFile(key, bytes, "application/pdf")).resolves.toBe(blobUrl);
    expect(put).toHaveBeenCalledWith(`resumes/${key}`, bytes, {
      access: "private", contentType: "application/pdf", token: "private", addRandomSuffix: false, allowOverwrite: false,
    });
    await expect(readResumeFile(blobUrl)).resolves.toBe(stream);
    expect(get).toHaveBeenCalledWith(blobUrl, { access: "private", token: "private", useCache: false });
  });

  it("refuses a public Supabase bucket even when configured as the destination", async () => {
    vi.stubEnv("CV_PRIVATE_SUPABASE_BUCKET", "cv-private");
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_KEY", "fake-service-key");
    const from = vi.fn();
    vi.mocked(createClient).mockReturnValue({
      storage: { getBucket: vi.fn().mockResolvedValue({ data: { public: true } }), from },
    } as unknown as ReturnType<typeof createClient>);
    await expect(uploadResumeFile(key, bytes, "application/pdf")).rejects.toThrow("CV bucket is not private");
    expect(from).not.toHaveBeenCalled();
  });

  it("uses the correct legacy provider for cleanup, even when new uploads use private Blob", async () => {
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("SUPABASE_SERVICE_KEY", "fake-service-key");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "legacy");
    vi.stubEnv("CV_PRIVATE_BLOB_READ_WRITE_TOKEN", "private");
    const remove = vi.fn().mockResolvedValue({ data: [] });
    const from = vi.fn(() => ({ remove }));
    vi.mocked(createClient).mockReturnValue({ storage: { from } } as unknown as ReturnType<typeof createClient>);

    await deleteResumeFile(legacySupabase);
    expect(from).toHaveBeenCalledWith("resumes");
    expect(remove).toHaveBeenCalledWith(["123456-cv.pdf"]);
    await deleteResumeFile(legacyBlob);
    expect(del).toHaveBeenCalledWith(legacyBlob, { token: "legacy" });
    await deleteResumeFile(blobUrl);
    expect(del).toHaveBeenCalledWith(blobUrl, { token: "private" });
  });

  it("does not accept unknown origins, URL parameters or nested local paths", () => {
    for (const invalid of [
      "https://unrelated.example/resume.pdf", `${legacyBlob}?example=1`,
      "/uploads/../private.pdf", "https://a.public.blob.vercel-storage.com/path/cv.pdf",
    ]) {
      expect(() => parseResumeFile(invalid)).toThrow("Unsupported CV storage reference");
    }
  });
});
