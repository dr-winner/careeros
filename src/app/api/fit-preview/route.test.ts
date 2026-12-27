import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", async () => {
  const actual = await vi.importActual<typeof import("@/lib/env")>("@/lib/env");
  return { ...actual, hasAiProviderConfigured: () => true };
});

vi.mock("@/lib/fit-preview-run", () => ({
  assessFitPreview: vi.fn(),
}));

import { AiUnavailableError } from "@/lib/ai";
import { assessFitPreview } from "@/lib/fit-preview-run";
import { POST } from "./route";

const jobText = "Data Analyst: build and present weekly KPI dashboards using Excel, SQL and Power BI. Clean incoming sales data and explain results to the regional operations teams.";
const cvText = "UNIQUE_CV_MARKER Analyst with experience analysing sales data, writing SQL queries and creating weekly reports in Excel. I also helped an operations team use the numbers to identify stock gaps across retail sites.";

function request(ip: string) {
  return new NextRequest("http://localhost/api/fit-preview", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ jobText, cvText }),
  });
}

describe("POST /api/fit-preview", () => {
  beforeEach(() => {
    vi.mocked(assessFitPreview).mockReset();
  });

  it("returns the derived report and does not log the CV", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(assessFitPreview).mockResolvedValue({
      fitScore: 75,
      verdict: "Good Fit",
      matchedSkills: ["Excel", "SQL"],
      missingCount: 1,
      teaser: "Your biggest gap is Power BI.",
      edit: { target: "the weekly reporting bullet", rewrite: "Created weekly reports in Excel." },
      suggestion: null,
    });

    const response = await POST(request("203.0.113.10"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ fitScore: 75, missingCount: 1, edit: { target: "the weekly reporting bullet" } });
    expect(vi.mocked(assessFitPreview).mock.calls[0]?.slice(0, 2)).toEqual([jobText, cvText]);
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it("logs only the error name when scoring fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(assessFitPreview).mockRejectedValue(new Error(`provider blew up while reading ${cvText}`));

    const response = await POST(request("203.0.113.11"));
    expect(response.status).toBe(500);
    expect(error).toHaveBeenCalledWith("Fit preview error:", "Error");
    const logged = error.mock.calls.flat().map(String).join(" ");
    expect(logged).not.toContain("UNIQUE_CV_MARKER");
    error.mockRestore();
  });

  it("returns 503 when every AI provider is unavailable", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(assessFitPreview).mockRejectedValue(new AiUnavailableError(["groq BadRequestError 400", "tokenrouter NotFoundError 404"]));

    const response = await POST(request("203.0.113.12"));
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: "The instant preview is briefly unavailable — sign up free to run a full analysis.",
    });
    expect(error).toHaveBeenCalledWith("Fit preview error:", "AiUnavailableError");
    const logged = error.mock.calls.flat().map(String).join(" ");
    expect(logged).not.toContain("UNIQUE_CV_MARKER");
    error.mockRestore();
  });
});
