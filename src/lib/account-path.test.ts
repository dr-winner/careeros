import { describe, expect, it } from "vitest";
import { ACCOUNT_CONTINUE_LABEL, ACCOUNT_PATH_STEPS } from "./account-path";

describe("public account path copy", () => {
  it("names the four signed-in steps a visitor can take after a fit check", () => {
    expect(ACCOUNT_PATH_STEPS.map((step) => step.title)).toEqual([
      "Save this CV",
      "Watch scored jobs",
      "Review an application pack",
      "Follow up after you apply",
    ]);
  });

  it("keeps the privacy and never-submit promises in the public path", () => {
    const text = ACCOUNT_PATH_STEPS.map((step) => `${step.title} ${step.body}`).join(" ");
    expect(text).toContain("stored only if you choose an account and save it");
    expect(text).toContain("CareerOS never submits the application");
    expect(text).toContain("CareerOS never emails the employer");
    expect(text).toContain("tailored CV is Premium");
    expect(ACCOUNT_CONTINUE_LABEL).toBe("Save this check on a free account");
  });
});
