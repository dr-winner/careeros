import { expect, test } from "@playwright/test";

const statePath = process.env.CAREEROS_TEST_STORAGE_STATE;
const mustRun = process.env.CAREEROS_REQUIRE_AUTH_SMOKE === "1";

// Use a disposable preview account. No session artifacts in reports.
test.use({
  storageState: statePath,
  trace: "off",
  screenshot: "off",
  video: "off",
});

test.describe("Release smoke: signed-in CareerOS", () => {
  test("provisions the CareerOS profile and opens the dashboard", async ({ page, baseURL }) => {
    test.skip(!statePath && !mustRun, "Requires a disposable preview account session");
    expect(statePath, "Set CAREEROS_TEST_STORAGE_STATE to the preview account's session file").toBeTruthy();
    expect(process.env.BASE_URL, "Set BASE_URL to the candidate preview").toBeTruthy();

    const origin = new URL(baseURL!).origin;
    await page.goto("/dashboard");
    await expect(page).toHaveURL((url) => url.origin === origin &&
      ["/dashboard", "/guided-onboarding"].includes(url.pathname));

    // Use the browser session in a real same-origin request, like the app does.
    // The profile endpoint provisions first-time users and exercises the database.
    const provisioned = await page.evaluate(async () => {
      const response = await fetch("/api/user/profile", { cache: "no-store", redirect: "error" });
      if (!response.ok) return { status: response.status, hasUser: false };
      const payload: { user?: { id?: string } } = await response.json();
      return { status: response.status, hasUser: typeof payload.user?.id === "string" };
    });
    expect(provisioned).toEqual({ status: 200, hasUser: true });

    const dashboard = page.getByRole("heading", { name: "Dashboard", exact: true });
    const skipSetup = page.getByRole("button", { name: "Skip setup", exact: true }).first();
    await expect(dashboard.or(skipSetup)).toBeVisible();
    if (await skipSetup.isVisible()) {
      const saved = page.waitForResponse((r) =>
        new URL(r.url()).pathname === "/api/user/onboarding" && r.request().method() === "POST",
      );
      await skipSetup.click();
      expect((await saved).ok()).toBe(true);
    }
    await expect(page).toHaveURL(new URL("/dashboard", origin).href);
    await expect(dashboard).toBeVisible();
    await page.reload();
    await expect(dashboard).toBeVisible();
  });
});
