import { afterEach, describe, expect, it, vi } from "vitest";
import { hasCompletedOnboardingLocally, rememberConfirmedOnboarding, saveOnboardingRequest } from "./onboarding-client";

afterEach(() => vi.unstubAllGlobals());

describe("onboarding completion cache", () => {
  it("bridges refresh only for the confirmed account and never reads the old global flag", () => {
    const values = new Map([["onboardingComplete", "true"]]);
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    });
    expect(hasCompletedOnboardingLocally("user_1")).toBe(false);
    rememberConfirmedOnboarding("user_1");
    expect(hasCompletedOnboardingLocally("user_1")).toBe(true);
    expect(hasCompletedOnboardingLocally("user_2")).toBe(false);
  });

  it("works when browser storage is unavailable", () => {
    vi.stubGlobal("window", {});
    expect(() => rememberConfirmedOnboarding("user_1")).not.toThrow();
    expect(hasCompletedOnboardingLocally("user_1")).toBe(false);
  });
});

describe("onboarding saves", () => {
  const path = "/api/user/onboarding";
  const request = { method: "POST" };
  const fallback = "Could not finish setup.";

  it("accepts confirmed JSON, not all 2xx responses", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ success: true }))
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(new Response("<html>Sign in</html>"));
    vi.stubGlobal("fetch", fetch);
    await expect(saveOnboardingRequest(path, request, fallback)).resolves.toBeUndefined();
    await expect(saveOnboardingRequest(path, request, fallback)).rejects.toThrow(fallback);
    await expect(saveOnboardingRequest(path, request, fallback)).rejects.toThrow(fallback);
  });

  it("shows safe validation errors and handles eventual retry", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: "Choose a valid frequency." }, { status: 400 }))
      .mockRejectedValueOnce(new Error("connection reset"))
      .mockResolvedValueOnce(Response.json({ error: "Unexpected provider metadata" }, { status: 500 }))
      .mockResolvedValueOnce(Response.json({ success: true }));
    vi.stubGlobal("fetch", fetch);
    await expect(saveOnboardingRequest(path, request, fallback)).rejects.toThrow("Choose a valid frequency.");
    await expect(saveOnboardingRequest(path, request, fallback)).rejects.toThrow("Check your connection");
    await expect(saveOnboardingRequest(path, request, fallback)).rejects.toThrow(fallback);
    await expect(saveOnboardingRequest(path, request, fallback)).resolves.toBeUndefined();
  });
});
