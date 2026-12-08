import { expect, test } from "@playwright/test";

const statePath = process.env.CAREEROS_TEST_STORAGE_STATE;
const required = process.env.CAREEROS_REQUIRE_FIT_HANDOFF_SMOKE === "1";

test.use({ storageState: statePath, trace: "off", screenshot: "off", video: "off" });

test("a recent fit summary appears before optional setup for a new preview account", async ({ page, baseURL }) => {
  test.skip(!required, "Opt in only with a new disposable Preview account and isolated services");
  expect(statePath, "Set the path to the disposable Preview account's session").toBeTruthy();
  expect(process.env.BASE_URL, "Set BASE_URL to the deployed candidate preview").toBeTruthy();
  const origin = new URL(baseURL!).origin;
  expect(new URL(origin).hostname).not.toMatch(/(^|\.)careeros\.live$/);
  await page.addInitScript(() => {
    if (location.pathname !== "/dashboard") return;
    sessionStorage.setItem("careeros_fit_summary_v1", JSON.stringify({
      fitScore: 76,
      missingCount: 1,
      expiresAt: Date.now() + 60_000,
    }));
  });
  await page.goto("/dashboard");
  await expect(page).toHaveURL(new URL("/dashboard", origin).href);
  await expect(page.getByText("Your instant check: 76% estimated fit")).toBeVisible();
  await page.getByRole("link", { name: "Set up my profile" }).click();
  await expect(page).toHaveURL(new URL("/guided-onboarding", origin).href);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await page.getByRole("button", { name: "Skip this step", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "CV text", exact: true })).toBeVisible();
  await expect(page.locator("input[type=file]")).toHaveCount(0);
});
