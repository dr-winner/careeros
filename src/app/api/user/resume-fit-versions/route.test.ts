import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { getDbUserId } from "@/lib/auth";
import { prisma } from "@/lib/db";

vi.mock("@/lib/auth", () => ({ getDbUserId: vi.fn() }));
vi.mock("@/lib/db", () => ({ prisma: { resume: { findMany: vi.fn() } } }));

describe("CV comparison version API", () => {
  beforeEach(() => vi.resetAllMocks());

  it("requires authentication before querying any resume data", async () => {
    vi.mocked(getDbUserId).mockResolvedValue(null);
    expect((await GET()).status).toBe(401);
    expect(prisma.resume.findMany).not.toHaveBeenCalled();
  });

  it("selects only the current user's relevant metadata and prevents shared caching", async () => {
    vi.mocked(getDbUserId).mockResolvedValue("synthetic-user");
    vi.mocked(prisma.resume.findMany).mockResolvedValueOnce([{
      id: "synthetic-a", originalName: "Demo resume.pdf", versionLabel: "Version A",
      skills: [{ skillName: "Python" }], parsedText: "Should not serialize",
    }] as never);
    const response = await GET();
    expect(prisma.resume.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: "synthetic-user" },
      select: { id: true, originalName: true, versionLabel: true, skills: { select: { skillName: true } } },
    }));
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ versions: [{ id: "synthetic-a", label: "Version A", skills: ["Python"] }] });
  });
});
