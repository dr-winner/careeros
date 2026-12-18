import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { GET } from "./download/route";
import { DELETE } from "./route";

const { auth, getDbUser, readResumeFile, deleteResumeFile, findFirst, deleteRecord, transaction, nextResume, update } = vi.hoisted(() => ({
  auth: vi.fn(), getDbUser: vi.fn(), readResumeFile: vi.fn(), deleteResumeFile: vi.fn(),
  findFirst: vi.fn(), deleteRecord: vi.fn(), transaction: vi.fn(), nextResume: vi.fn(), update: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({ auth }));
vi.mock("@/lib/auth", () => ({ getDbUser }));
vi.mock("@/lib/storage", () => ({ readResumeFile, deleteResumeFile }));
vi.mock("@/lib/db", () => ({
  prisma: { resume: { findFirst }, $transaction: transaction },
}));

const id = "resume-id";
const context = { params: Promise.resolve({ id }) };
const request = new Request("https://example.test/api/user/resumes/resume-id") as NextRequest;
const fileUrl = "https://example-private.invalid/resumes/cv.pdf";

beforeEach(() => {
  vi.resetAllMocks();
  transaction.mockImplementation(async (callback) => callback({
    resume: { delete: deleteRecord, findFirst: nextResume, update },
  }));
});

describe("original CV download", () => {
  it("requires authentication", async () => {
    auth.mockResolvedValue({ userId: null });
    expect((await GET(request, context)).status).toBe(401);
    expect(readResumeFile).not.toHaveBeenCalled();
  });

  it("scopes the lookup to the signed in owner and does not retrieve another user's file", async () => {
    auth.mockResolvedValue({ userId: "other" });
    findFirst.mockResolvedValue(null);
    expect((await GET(request, context)).status).toBe(404);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id, user: { clerkId: "other" } },
      select: { fileUrl: true, originalName: true },
    });
    expect(readResumeFile).not.toHaveBeenCalled();
  });

  it("streams the owner file without a provider redirect or browser cache", async () => {
    auth.mockResolvedValue({ userId: "owner" });
    findFirst.mockResolvedValue({ fileUrl, originalName: 'my "CV".pdf' });
    readResumeFile.mockResolvedValue(new Response("fake file").body);
    const response = await GET(request, context);
    expect(await response.text()).toBe("fake file");
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="my--CV-.pdf"');
  });
});

describe("CV deletion", () => {
  it("keeps the record when the original cannot be deleted", async () => {
    getDbUser.mockResolvedValue({ id: "owner" });
    findFirst.mockResolvedValue({ id, fileUrl });
    deleteResumeFile.mockRejectedValue(new Error("storage unavailable"));
    expect((await DELETE(request, context)).status).toBe(503);
    expect(transaction).not.toHaveBeenCalled();
  });

  it("deletes the file before removing the row and updates the primary CV in the transaction", async () => {
    getDbUser.mockResolvedValue({ id: "owner" });
    findFirst.mockResolvedValue({ id, fileUrl });
    deleteRecord.mockResolvedValue({ isPrimary: true });
    nextResume.mockResolvedValue({ id: "replacement" });
    expect((await DELETE(request, context)).status).toBe(200);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id, userId: "owner" }, select: { id: true, fileUrl: true },
    });
    expect(deleteResumeFile).toHaveBeenCalledBefore(deleteRecord);
    expect(deleteRecord).toHaveBeenCalledWith({ where: { id, userId: "owner", fileUrl }, select: { isPrimary: true } });
    expect(update).toHaveBeenCalledWith({ where: { id: "replacement" }, data: { isPrimary: true } });
  });

  it("removes a pasted CV without requiring a storage request", async () => {
    getDbUser.mockResolvedValue({ id: "owner" });
    findFirst.mockResolvedValue({ id, fileUrl: null });
    deleteRecord.mockResolvedValue({ isPrimary: false });
    expect((await DELETE(request, context)).status).toBe(200);
    expect(deleteResumeFile).not.toHaveBeenCalled();
  });
});
