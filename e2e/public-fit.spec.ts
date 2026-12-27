import { expect, test } from "@playwright/test";

const jobText = "Data Analyst: build and present weekly KPI dashboards using Excel, SQL and Power BI. Clean incoming sales data and explain results to the regional operations teams.";
const cvText = "Analyst with experience analysing sales data, writing SQL queries and creating weekly reports in Excel. I also helped an operations team use the numbers to identify stock gaps across retail sites.";

test.beforeEach(async ({ page, baseURL }) => {
  const origin = new URL(baseURL || "http://localhost:3000").origin;
  await page.context().addCookies([{ name: "__clerk_db_jwt", value: "testjwt", url: origin }]);
  await page.route("**/*", async (route) => {
    const host = new URL(route.request().url()).host;
    if (/clerk|sentry|posthog/i.test(host)) return route.abort();
    return route.continue();
  });
});

test("the sample is labeled, free, and never calls the scorer or carries a result", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/fit-preview", (route) => { calls++; return route.abort(); });
  await page.goto("/cv-fit-check");
  await expect(page.getByRole("heading", { name: "Compare your CV with a job advert" })).toBeVisible();
  await page.getByRole("button", { name: /Try a sample result/i }).click();
  const checker = page.locator("#fit-check");
  await expect(checker.getByRole("heading", { name: "Example: Data Analyst" })).toBeFocused();
  await expect(checker.getByText("Fictional advert and CV · illustrative score")).toBeVisible();
  await expect(page.getByRole("link", { name: "Save this check on a free account" })).toHaveCount(0);
  await expect.poll(() => calls).toBe(0);
  expect(await page.evaluate(() => sessionStorage.getItem("careeros_fit_summary_v1"))).toBeNull();
  expect(await page.evaluate(() => sessionStorage.getItem("careeros_fit_handoff_v1"))).toBeNull();
  await page.getByRole("button", { name: "Check my own fit" }).click();
  await expect(page.getByRole("textbox", { name: "Job advert", exact: true })).toBeFocused();
});

test("the paste flow preserves both fields after a retryable error and presents the result", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/fit-preview", async (route) => {
    calls++;
    expect(route.request().postDataJSON()).toEqual({ jobText, cvText });
    await route.fulfill(calls === 1
      ? { status: 503, json: { error: "test outage" } }
      : { status: 200, json: { fitScore: 78, verdict: "Good fit", matchedSkills: ["Excel", "SQL"], missingCount: 1, teaser: "The CV doesn’t show Power BI.", edit: { target: "the weekly reporting bullet", rewrite: "Created weekly reports in Excel and wrote SQL queries against sales data." } } });
  });
  await page.goto("/");
  await page.locator("main").getByRole("link", { name: "Check my fit" }).first().click();
  await expect(page).toHaveURL(/#fit-check$/);
  await page.getByRole("textbox", { name: "Job advert", exact: true }).fill(jobText);
  await page.getByRole("button", { name: /Next: Add your CV/ }).click();
  await expect(page.getByLabel("CV text")).toBeFocused();
  await page.getByLabel("CV text").fill(cvText);
  const submit = page.getByRole("button", { name: /score my fit/i });
  await submit.click();
  await expect(page.locator("#fit-error")).toContainText("Your text is still here");
  await expect(page.getByLabel("CV text")).toHaveValue(cvText);
  await submit.click();
  await expect(page.getByRole("heading", { name: "Good fit" })).toBeFocused();
  await expect(page.getByRole("img", { name: "78% estimated fit" })).toBeVisible();
  await expect(page.getByText("Created weekly reports in Excel and wrote SQL queries against sales data.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy rewrite" })).toBeVisible();
  await expect(page.getByText("If you have relevant experience, add a bullet")).toHaveCount(0);
  const share = await page.getByRole("link", { name: "Share the free tool on WhatsApp" }).getAttribute("href");
  expect(decodeURIComponent(share ?? "")).toContain("https://careeros.live/cv-fit-check?");
  expect(decodeURIComponent(share ?? "")).not.toContain("78%");
});

test("continuing to an account keeps the paste in this tab and out of the address", async ({ page }) => {
  await page.route("**/*", async (route) => {
    const host = new URL(route.request().url()).host;
    if (/clerk|sentry|posthog/i.test(host)) return route.abort();
    if (route.request().url().includes("/api/fit-preview")) {
      return route.fulfill({ status: 200, json: {
        fitScore: 78,
        verdict: "Good fit",
        matchedSkills: ["Excel", "SQL"],
        missingCount: 1,
        teaser: "The CV doesn’t show Power BI.",
        edit: null,
        suggestion: "If you have used Power BI, add a bullet naming the dashboard and who used it.",
      } });
    }
    return route.continue();
  });
  await page.goto("/cv-fit-check");
  await page.getByRole("textbox", { name: "Job advert", exact: true }).fill(jobText);
  await page.getByRole("button", { name: /Next: Add your CV/ }).click();
  await page.getByLabel("CV text").fill(cvText);
  await page.getByRole("button", { name: /score my fit/i }).click();
  await expect(page.locator("#fit-check").getByRole("heading", { name: "Good fit" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 800 });
  const width = await page.evaluate(() => ({
    viewport: window.innerWidth,
    site: document.documentElement.scrollWidth,
  }));
  expect(width.site).toBeLessThanOrEqual(width.viewport);
  expect(await page.evaluate(() => sessionStorage.getItem("careeros_fit_handoff_v1"))).toBeNull();
  await expect(page.getByText("If you do not continue, they are not kept.")).toBeVisible();

  await expect(page.getByRole("button", { name: "Copy next step" })).toBeVisible();
  await expect(page.locator("#fit-check").getByRole("heading", { name: "A free account can keep this search going." })).toBeVisible();
  await expect(page.locator("#fit-check").getByText("CareerOS never submits the application.")).toBeVisible();
  await page.getByRole("link", { name: "Save this check on a free account" }).click();
  await expect(page).toHaveURL(/\/sign-up/);
  const address = decodeURIComponent(page.url());
  expect(address).not.toContain("Power BI");
  expect(address).not.toContain("stock gaps");
  const stored = JSON.parse(await page.evaluate(() => sessionStorage.getItem("careeros_fit_handoff_v1") || "null"));
  expect(stored.cvText).toBe(cvText);
  expect(stored.jobText).toBe(jobText);
  expect(stored.expiresAt).toBeGreaterThan(Date.now());
  expect(Object.keys(stored).sort()).toEqual(["cvText", "expiresAt", "jobText"]);
  await expect(page.getByText("Your CV and the Data Analyst advert from this fit check are ready in this tab.")).toBeVisible();
  await expect(page.getByText("This stays in this browser tab only. It is not saved unless you finish and save it.")).toBeVisible();
  await expect(page.getByText(cvText)).toHaveCount(0);

  await page.goBack();
  const another = page.getByRole("button", { name: "Check another role" });
  if (await another.count()) {
    await another.click();
  } else {
    await page.getByRole("textbox", { name: "Job advert", exact: true }).fill("A different fictional advert.");
  }
  expect(await page.evaluate(() => sessionStorage.getItem("careeros_fit_handoff_v1"))).toBeNull();
});

test("a gap still shows when the count is zero and the edit is specific", async ({ page }) => {
  await page.route("**/api/fit-preview", async (route) => {
    await route.fulfill({ status: 200, json: {
      fitScore: 85,
      verdict: "Strong Match",
      matchedSkills: ["Excel", "SQL"],
      missingCount: 0,
      teaser: "Your biggest gap is Power BI.",
      edit: { target: "the weekly reporting bullet", rewrite: "Created weekly reports in Excel from the sales extract." },
    } });
  });
  await page.goto("/cv-fit-check");
  await page.getByRole("textbox", { name: "Job advert", exact: true }).fill(jobText);
  await page.getByRole("button", { name: /Next: Add your CV/ }).click();
  await page.getByLabel("CV text").fill(cvText);
  await page.getByRole("button", { name: /score my fit/i }).click();
  const checker = page.locator("#fit-check");
  await expect(checker.getByText("Your biggest gap is Power BI.")).toBeVisible();
  await expect(checker.getByText("Created weekly reports in Excel from the sales extract.")).toBeVisible();
  await expect(checker.getByText("not clearly evidenced")).toHaveCount(0);
});

test("a complete match does not invent a gap or a next step", async ({ page }) => {
  await page.route("**/api/fit-preview", async (route) => {
    await route.fulfill({ status: 200, json: {
      fitScore: 100,
      verdict: "Strong Match",
      matchedSkills: ["Excel", "SQL", "Weekly reporting"],
      missingCount: 0,
      teaser: "",
      edit: null,
    } });
  });
  await page.goto("/cv-fit-check");
  await page.getByRole("textbox", { name: "Job advert", exact: true }).fill(jobText);
  await page.getByRole("button", { name: /Next: Add your CV/ }).click();
  await page.getByLabel("CV text").fill(cvText);
  await page.getByRole("button", { name: /score my fit/i }).click();
  const checker = page.locator("#fit-check");
  await expect(checker.getByRole("heading", { name: "Strong Match" })).toBeVisible();
  await expect(checker.getByText("Excel")).toBeVisible();
  await expect(checker.getByText("not clearly evidenced")).toHaveCount(0);
  await expect(checker.getByText("Next step")).toHaveCount(0);
  await expect(checker.getByText("biggest gap")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Copy summary" })).toBeVisible();
});

test("an honest suggestion is shown when there is no usable rewrite", async ({ page }) => {
  await page.route("**/api/fit-preview", async (route) => {
    await route.fulfill({ status: 200, json: {
      fitScore: 75,
      verdict: "Good Fit",
      matchedSkills: ["Excel", "SQL"],
      missingCount: 1,
      teaser: "Your biggest gap is Power BI.",
      edit: null,
      suggestion: "If you have used Power BI, add a bullet naming the dashboard and who used it.",
    } });
  });
  await page.goto("/cv-fit-check");
  await page.getByRole("textbox", { name: "Job advert", exact: true }).fill(jobText);
  await page.getByRole("button", { name: /Next: Add your CV/ }).click();
  await page.getByLabel("CV text").fill(cvText);
  await page.getByRole("button", { name: /score my fit/i }).click();
  const checker = page.locator("#fit-check");
  await expect(checker.getByText("If you have used Power BI, add a bullet naming the dashboard and who used it.")).toBeVisible();
  await expect(checker.getByText("Next step:")).toBeVisible();
  await expect(page.getByRole("button", { name: "Copy next step" })).toBeVisible();
  await expect(checker.getByText(/Change the /)).toHaveCount(0);
});

test("sign-up without a fit handoff does not show the carried-check banner", async ({ page }) => {
  await page.goto("/sign-up");
  await expect(page.getByRole("heading", { name: "Keep going after the fit check." })).toBeVisible();
  await expect(page.getByText("Watch scored jobs")).toBeVisible();
  await expect(page.getByText("Your fit check is still here")).toHaveCount(0);
  await expect(page.getByText("ready in this tab")).toHaveCount(0);
  await expect(page.getByText("Loading sign up…")).toHaveCount(0);
});

test("the worked example uses the same report structure as a real fit result", async ({ page }) => {
  await page.goto("/cv-fit-check#fit-example");
  const example = page.locator("#fit-example");
  await expect(example).toBeVisible();
  await expect(page).toHaveURL(/#fit-example$/);
  await expect(example.getByRole("heading", { name: "Data Analyst in Accra" })).toBeVisible();
  await expect(example.getByText("Worked example / Fictional advert and CV")).toBeVisible();
  await expect(example.getByRole("img", { name: "75% estimated fit" })).toBeVisible();
  await expect(example.getByText("Fictional advert and CV · illustrative score")).toBeVisible();
  await expect(example.getByRole("heading", { name: "Good Fit", exact: true })).toBeVisible();
  await expect(example.getByText("Evidence of a match")).toBeVisible();
  await expect(example.getByText("Excel", { exact: true })).toBeVisible();
  await expect(example.getByText("SQL", { exact: true })).toBeVisible();
  await expect(example.getByText("Weekly reporting", { exact: true })).toBeVisible();
  await expect(example.getByText("1 requirement not clearly evidenced")).toBeVisible();
  await expect(example.getByText("Your biggest gap is Power BI. The CV shows spreadsheet reports and SQL queries, but not a Power BI dashboard.")).toBeVisible();
  await expect(example.getByText("Next step:")).toBeVisible();
  await expect(example.getByText("Created weekly sales reports in Excel from SQL queries and helped the operations team identify stock gaps across retail sites.")).toBeVisible();
  await expect(example.getByText("What the job asks for")).toHaveCount(0);
  await expect(example.getByText("What the CV actually shows")).toHaveCount(0);
  await expect(example.getByText(/I built a Power BI/i)).toHaveCount(0);
  await expect(example.getByRole("link", { name: "Check my own fit" })).toHaveAttribute("href", "#fit-check");

  await page.getByRole("button", { name: /Try a sample result/i }).click();
  const sample = page.locator("#fit-check");
  await expect(sample.getByRole("img", { name: "75% estimated fit" })).toBeVisible();
  await expect(sample.getByText("Evidence of a match")).toBeVisible();
  await expect(sample.getByText("1 requirement not clearly evidenced")).toBeVisible();
  await expect(sample.getByText("Your biggest gap is Power BI. The CV shows spreadsheet reports and SQL queries, but not a Power BI dashboard.")).toBeVisible();
  await expect(sample.getByText("Created weekly sales reports in Excel from SQL queries and helped the operations team identify stock gaps across retail sites.")).toBeVisible();
});

test("the worked example stays readable on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/cv-fit-check#fit-example");
  const example = page.locator("#fit-example");
  await expect(example.getByRole("img", { name: "75% estimated fit" })).toBeVisible();
  await expect(example.getByRole("heading", { name: "Good Fit", exact: true })).toBeVisible();
  const width = await page.evaluate(() => ({
    viewport: window.innerWidth,
    site: document.documentElement.scrollWidth,
  }));
  expect(width.site).toBeLessThanOrEqual(width.viewport);
});

test("the homepage fits a narrow phone and keeps the checker reachable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Know your fit");
  await expect(page.getByRole("heading", { name: "The check is the start. A free account can keep going." })).toBeVisible();
  await expect(page.getByText("Watch scored jobs")).toBeVisible();
  const width = await page.evaluate(() => ({
    viewport: window.innerWidth,
    site: document.documentElement.scrollWidth,
  }));
  expect(width.site).toBeLessThanOrEqual(width.viewport);
  await page.locator("main").getByRole("link", { name: "Check my fit" }).click();
  await expect(page.getByRole("textbox", { name: "Job advert", exact: true })).toBeVisible();
});
