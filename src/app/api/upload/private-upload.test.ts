import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { POST } from "./route";

const { getDbUser, count, findFirst, create, uploadResumeFile, deleteResumeFile, extractText } = vi.hoisted(() => ({
  getDbUser: vi.fn(), count: vi.fn(), findFirst: vi.fn(), create: vi.fn(),
  uploadResumeFile: vi.fn(), deleteResumeFile: vi.fn(), extractText: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ getDbUser }));
vi.mock("@/lib/db", () => ({ prisma: { resume: { count, findFirst, create } } }));
vi.mock("@/lib/storage", () => ({ uploadResumeFile, deleteResumeFile }));
vi.mock("@/lib/ratelimit", () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }), getRateLimitHeaders: vi.fn(),
  RATE_LIMITS: { upload: {} },
}));
vi.mock("@/lib/env", () => ({ hasAiProviderConfigured: () => false }));
vi.mock("unpdf", () => ({ getDocumentProxy: vi.fn(), extractText }));

const syntheticCV = "Test Candidate\nWork Experience: Backend engineer at a fictional supplier. Built internal tools to support inventory and wrote documentation and automated tests.\nEducation: A fictional university.\nSkills: Python, PostgreSQL, and written communication.\n";
const reference = "private-storage-reference";

function uploadRequest() {
  return new Request("https://example.test/api/upload", {
    method: "POST",
    headers: { "content-type": "application/pdf", "x-file-type": "application/pdf", "x-file-name": "test.pdf" },
    body: new Uint8Array([1, 2, 3]),
  }) as NextRequest;
}

beforeEach(() => {
  vi.clearAllMocks();
  getDbUser.mockResolvedValue({ id: "owner", fullName: "Existing", phone: "existing" });
  count.mockResolvedValue(0);
  findFirst.mockReset().mockResolvedValue(null);
  create.mockReset().mockResolvedValue({ id: "cv-1", isPrimary: true, versionLabel: "Primary" });
  extractText.mockResolvedValue({ text: syntheticCV });
  uploadResumeFile.mockReset().mockResolvedValue(reference);
  deleteResumeFile.mockResolvedValue(undefined);
});

describe("private binary CV upload", () => {
  it("does not store a rejected or duplicate original", async () => {
    extractText.mockResolvedValueOnce({ text: "not a CV" });
    expect((await POST(uploadRequest())).status).toBe(400);
    findFirst.mockResolvedValueOnce({ id: "existing" });
    expect((await POST(uploadRequest())).status).toBe(409);
    expect(uploadResumeFile).not.toHaveBeenCalled();
  });

  it("does not expose the provider reference in the upload response", async () => {
    const result = await POST(uploadRequest());
    expect(result.status).toBe(200);
    expect(create.mock.calls[0][0].data.fileUrl).toBe(reference);
    expect(await result.text()).not.toContain(reference);
  });

  it("attempts object cleanup after a confirmed unsuccessful database write", async () => {
    create.mockRejectedValueOnce(new Error("database failed"));
    expect((await POST(uploadRequest())).status).toBe(500);
    expect(deleteResumeFile).toHaveBeenCalledWith(reference);
  });

  it("does not erase a file when the database may have committed", async () => {
    create.mockRejectedValueOnce(new Error("connection interrupted after commit"));
    findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "landed" });
    expect((await POST(uploadRequest())).status).toBe(500);
    expect(deleteResumeFile).not.toHaveBeenCalled();
  });
});
