import { describe, expect, it } from "vitest";
import { FIT_EXAMPLE_RESULT } from "./fit-example";
import { shouldShowFitGap } from "./fit-preview-view";

describe("FIT_EXAMPLE_RESULT", () => {
  it("stays a labeled fictional report with a shown gap and an honest rewrite", () => {
    expect(FIT_EXAMPLE_RESULT.fitScore).toBe(75);
    expect(FIT_EXAMPLE_RESULT.verdict).toBe("Good Fit");
    expect(FIT_EXAMPLE_RESULT.matchedSkills).toEqual(["Excel", "SQL", "Weekly reporting"]);
    expect(FIT_EXAMPLE_RESULT.missingCount).toBe(1);
    expect(FIT_EXAMPLE_RESULT.teaser).toMatch(/Power BI/);
    expect(FIT_EXAMPLE_RESULT.edit.rewrite).not.toMatch(/Power BI/i);
    expect(shouldShowFitGap(FIT_EXAMPLE_RESULT)).toBe(true);
  });
});
