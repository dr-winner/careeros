import { expect, test } from "@playwright/test";

const required = process.env.CAREEROS_REQUIRE_FIT_HANDOFF_SMOKE === "1";
const statePath = process.env.CAREEROS_TEST_STORAGE_STATE;
const previewOrigin = "https://careeros-git-fix-careeros-activation-pilot-dr-winners-projects.vercel.app";

test.skip(!required, "Opt in only with a disposable Clerk Preview account and isolated database");
test.use({ storageState: required ? statePath : undefined, trace: "off", screenshot: "off", video: "off", serviceWorkers: "block" });

// Validate the target before Playwright creates a browser context with the session.
test.beforeAll(({ baseURL }) => {
  if (!statePath) throw new Error("Set CAREEROS_TEST_STORAGE_STATE to the disposable Preview session file.");
  if (baseURL !== previewOrigin && baseURL !== `${previewOrigin}/`) {
    throw new Error(`Set BASE_URL to this draft PR’s protected Preview: ${previewOrigin}`);
  }
});

test("a recent fit summary appears before optional setup for a new preview account", async ({ page }) => {
  // This smoke tests the UI only. Prevent incidental app-origin write requests,
  // including dashboard profile sync. Real signup and saving require a separate check.
  await page.route(`${previewOrigin}/**`, (route) => {
    const method = route.request().method();
    return method === "GET" || method === "HEAD" || method === "OPTIONS"
      ? route.continue()
      : route.abort("blockedbyclient");
  });
  await page.addInitScript(() => {
    if (location.pathname !== "/dashboard") return;
    sessionStorage.setItem("careeros_fit_summary_v1", JSON.stringify({
      fitScore: 76,
      missingCount: 1,
      expiresAt: Date.now() + 60_000,
    }));
  });

  await page.goto("/dashboard");
  await expect(page).toHaveURL(`${previewOrigin}/dashboard`);
  await expect(page.getByText("Your instant check: 76% estimated fit")).toBeVisible();

  await page.getByRole("link", { name: "Add your CV text →", exact: true }).click();
  await expect(page).toHaveURL(`${previewOrigin}/resumes`);
  await page.getByRole("button", { name: "Add CV text", exact: true }).first().click();
  await expect(page.getByPlaceholder(/Paste your CV text here/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Upload file", exact: true })).toBeDisabled();

  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Set up my profile" }).click();
  await expect(page).toHaveURL(`${previewOrigin}/guided-onboarding`);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Skip this step", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "CV text", exact: true })).toBeVisible();
  await expect(page.locator("input[type=file]")).toHaveCount(0);
});
