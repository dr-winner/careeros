import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const services = vi.hoisted(() => ({
  auth: vi.fn(),
  getDbUser: vi.fn(),
  upsert: vi.fn(),
  updateUserMetadata: vi.fn(),
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: services.auth,
  clerkClient: async () => ({ users: { updateUserMetadata: services.updateUserMetadata } }),
}));
vi.mock("@/lib/auth", () => ({ getDbUser: services.getDbUser }));
vi.mock("@/lib/db", () => ({ prisma: { savedSearch: { upsert: services.upsert } } }));

import { POST } from "@/app/api/user/onboarding/route";

const request = (body?: string) => new NextRequest("https://careeros.test/api/user/onboarding", {
  method: "POST",
  ...(body ? { headers: { "content-type": "application/json" }, body } : {}),
});

const settings = JSON.stringify({
  preferences: { workModes: ["Remote"], remoteOnly: true },
  alert: { keywords: "Security Engineer", location: "Ghana", frequency: "daily" },
});

beforeEach(() => {
  vi.resetAllMocks();
  services.auth.mockResolvedValue({ userId: "user_1" });
  services.getDbUser.mockResolvedValue({ id: "db_1", clerkId: "user_1" });
  services.upsert.mockResolvedValue({ id: "onboard-alert:db_1" });
  services.updateUserMetadata.mockResolvedValue({});
});

describe("POST /api/user/onboarding", () => {
  it("requires authentication before writes", async () => {
    services.auth.mockResolvedValueOnce({ userId: null });
    expect((await POST(request(settings))).status).toBe(401);
    expect(services.upsert).not.toHaveBeenCalled();
    expect(services.updateUserMetadata).not.toHaveBeenCalled();
  });

  it("does not mark setup complete for invalid preferences or a broken request", async () => {
    expect((await POST(request("x"))).status).toBe(400);
    expect((await POST(request('{"alert":{"keywords":"","frequency":"hourly"}}'))).status).toBe(400);
    expect(services.upsert).not.toHaveBeenCalled();
    expect(services.updateUserMetadata).not.toHaveBeenCalled();
  });

  it("allows an intentional skip without writing unspecified preferences or alerts", async () => {
    const res = await POST(request("{}"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(services.getDbUser).not.toHaveBeenCalled();
    expect(services.upsert).not.toHaveBeenCalled();
    expect(services.updateUserMetadata).toHaveBeenCalledWith("user_1", {
      publicMetadata: { onboardingComplete: true },
    });
  });

  it("never marks setup complete when the requested alert fails to save", async () => {
    services.upsert.mockRejectedValueOnce(new Error("Temporary alert write failure"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await POST(request(settings))).status).toBe(500);
      expect(services.updateUserMetadata).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  it("targets the same account-owned alert after a lost completion response", async () => {
    services.updateUserMetadata.mockRejectedValueOnce(new Error("Temporary provider failure"));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect((await POST(request(settings))).status).toBe(500);
      expect((await POST(request(settings))).status).toBe(200);
      expect(services.upsert).toHaveBeenCalledTimes(2);
      expect(services.upsert.mock.calls[0]).toEqual(services.upsert.mock.calls[1]);
      expect(services.upsert).toHaveBeenCalledWith(expect.objectContaining({
        where: { id: "onboard-alert:db_1" },
        create: expect.objectContaining({ userId: "db_1", searchQuery: "Security Engineer" }),
      }));
      expect(services.updateUserMetadata).toHaveBeenLastCalledWith("user_1", {
        publicMetadata: { onboardingComplete: true, onboardingJobPreferences: { workModes: ["Remote"], remoteOnly: true } },
      });
    } finally {
      log.mockRestore();
    }
  });
});
