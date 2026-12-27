import { describe, expect, it, vi } from "vitest";
import { buildFitPreviewPrompt, deriveFitReport, honestEditSuggestion, isStyleOnlyRewrite, reportFieldsAgree, scoreRequirements, verdictForScore, type FitModelOutput } from "./fit-preview";
import { assessFitPreview } from "./fit-preview-run";
import { formatMockEval, legacyFieldsAgree, normalizeLegacyFitPreview, runMockEval } from "./fit-preview-eval";
import { fitReportCopyLabel, fitReportCopyText, shouldShowFitGap } from "./fit-preview-view";

const cv = "Analyst with experience analysing sales data, writing SQL queries and creating weekly reports in Excel. I also helped an operations team use the numbers to identify stock gaps across retail sites.";

function requirement(
  requirementName: string,
  status: "met" | "missing",
  importance: "required" | "preferred" = "required",
  evidence = "Shown in the CV.",
): FitModelOutput["requirements"][number] {
  return { requirement: requirementName, status, importance, evidence };
}

describe("verdictForScore", () => {
  it("uses the same bands as the job fit report", () => {
    expect(verdictForScore(100)).toBe("Strong Match");
    expect(verdictForScore(80)).toBe("Strong Match");
    expect(verdictForScore(79)).toBe("Good Fit");
    expect(verdictForScore(60)).toBe("Good Fit");
    expect(verdictForScore(59)).toBe("Partial Match");
    expect(verdictForScore(40)).toBe("Partial Match");
    expect(verdictForScore(39)).toBe("Reach Position");
    expect(verdictForScore(0)).toBe("Reach Position");
  });
});

describe("scoreRequirements", () => {
  it("weights required requirements double and ignores a model-supplied score", () => {
    const report = deriveFitReport({
      fitScore: 99,
      missingCount: 0,
      teaser: "Your biggest gap is lack of Power BI experience.",
      verdict: "Good Match",
      requirements: [
        requirement("Excel", "met"),
        requirement("SQL", "met"),
        requirement("Weekly reporting", "met"),
        requirement("Power BI", "missing", "required", "The CV shows Excel reports and SQL queries, not Power BI."),
      ],
      edit: {
        target: "the weekly sales reporting bullet",
        rewrite: "Created weekly reports in Excel from SQL queries and helped an operations team identify stock gaps across retail sites.",
      },
    }, cv);

    expect(report.fitScore).toBe(75);
    expect(report.verdict).toBe("Good Fit");
    expect(report.missingCount).toBe(1);
    expect(report.matchedSkills).toEqual(["Excel", "SQL", "Weekly reporting"]);
    expect(report.teaser).toBe("Your biggest gap is Power BI. The CV shows Excel reports and SQL queries, not Power BI.");
    expect(report.edit?.target).toBe("the weekly sales reporting bullet");
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("returns no gap text when every requirement is met", () => {
    const report = scoreRequirements({
      requirements: [
        requirement("Customer support", "met"),
        requirement("Zendesk", "met"),
        requirement("Written English", "met", "preferred"),
      ],
      edit: { target: "the inbox bullet", rewrite: "Answered customer email in Zendesk." },
    }, "Answered customer email in Zendesk and wrote help-centre articles.");

    expect(report.fitScore).toBe(100);
    expect(report.verdict).toBe("Strong Match");
    expect(report.missingCount).toBe(0);
    expect(report.teaser).toBe("");
    expect(report.edit).toBeNull();
    expect(report.teaser).not.toMatch(/gap/i);
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("names the required gap ahead of a preferred one and counts both", () => {
    const toolsCv = "Built internal tools in Python and queried PostgreSQL databases for the operations team.";
    const report = scoreRequirements({
      requirements: [
        requirement("Python", "met", "required", "Built internal tools in Python."),
        requirement("Django", "missing", "required", "Not shown in the CV."),
        requirement("PostgreSQL", "met", "required", "Queried PostgreSQL databases."),
        requirement("AWS", "missing", "preferred", "Not shown in the CV."),
      ],
      edit: {
        target: "the internal tools bullet",
        rewrite: "Built internal tools in Python and queried PostgreSQL databases for the operations team.",
      },
    }, toolsCv);

    expect(report.fitScore).toBe(57);
    expect(report.verdict).toBe("Partial Match");
    expect(report.missingCount).toBe(2);
    expect(report.teaser.startsWith("Your biggest gap is Django.")).toBe(true);
    expect(report.teaser).not.toMatch(/AWS/);
    expect(report.edit?.rewrite).toContain("PostgreSQL");
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("hits the 80, 60, and 40 score boundaries from the weights", () => {
    const strong = scoreRequirements({
      requirements: [requirement("A", "met"), requirement("B", "met"), requirement("Nice", "missing", "preferred", "Not shown.")],
      edit: null,
    }, cv);
    expect(strong.fitScore).toBe(80);
    expect(strong.missingCount).toBe(1);
    expect(strong.teaser).toBe("The advert lists Nice as nice to have, not as a must-have. The CV does not mention it.");
    expect(strong.teaser).not.toMatch(/biggest gap/i);
    expect(strong.suggestion).toContain("If you have not, do not add it just to improve a score.");
    expect(reportFieldsAgree(strong)).toBe(true);

    const good = scoreRequirements({
      requirements: [
        requirement("A", "met", "preferred"),
        requirement("B", "met", "preferred"),
        requirement("C", "met", "preferred"),
        requirement("Must", "missing", "required", "Not shown."),
      ],
      edit: null,
    }, cv);
    expect(good.fitScore).toBe(60);

    const partial = scoreRequirements({
      requirements: [
        requirement("Must", "met"),
        requirement("A", "missing", "preferred", "Not shown."),
        requirement("B", "missing", "preferred", "Not shown."),
        requirement("C", "missing", "preferred", "Not shown."),
      ],
      edit: null,
    }, cv);
    expect(partial.fitScore).toBe(40);
    expect(partial.verdict).toBe("Partial Match");
  });

  it("drops a rewrite that claims a missing skill the CV does not contain", () => {
    const report = scoreRequirements({
      requirements: [requirement("Excel", "met"), requirement("Power BI", "missing", "required", "Not shown in the CV.")],
      edit: {
        target: "the reporting bullet",
        rewrite: "Built Power BI dashboards for weekly sales.",
      },
    }, cv);
    expect(report.missingCount).toBe(1);
    expect(report.teaser.startsWith("Your biggest gap is Power BI.")).toBe(true);
    expect(report.edit).toBeNull();
    expect(report.suggestion).toBe("If you have used Power BI, add a bullet naming the dashboard and who used it.");
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("keeps a rewrite that only uses facts already in the CV", () => {
    const report = scoreRequirements({
      requirements: [requirement("Power BI", "missing", "required", "Not shown in the CV.")],
      edit: {
        target: "the weekly sales reporting bullet",
        rewrite: "Created weekly reports in Excel and helped an operations team identify stock gaps.",
      },
    }, cv);
    expect(report.edit).toEqual({
      target: "the weekly sales reporting bullet",
      rewrite: "Created weekly reports in Excel and helped an operations team identify stock gaps.",
    });
    expect(report.suggestion).toBeNull();
  });

  it("is deterministic for the same requirement list", () => {
    const model: FitModelOutput = {
      requirements: [requirement("Excel", "met"), requirement("Power BI", "missing")],
      edit: null,
    };
    expect(scoreRequirements(model, cv)).toEqual(scoreRequirements(model, cv));
  });

  it("caps matched skills at four and lists required skills first", () => {
    const report = scoreRequirements({
      requirements: [
        requirement("Preferred A", "met", "preferred"),
        requirement("Required A", "met"),
        requirement("Required B", "met"),
        requirement("Required C", "met"),
        requirement("Required D", "met"),
        requirement("Required E", "met"),
      ],
      edit: null,
    }, cv);
    expect(report.matchedSkills).toEqual(["Required A", "Required B", "Required C", "Required D"]);
    expect(report.fitScore).toBe(100);
  });

  it("rejects an empty requirement list without echoing the CV", () => {
    expect(() => deriveFitReport({ requirements: [], edit: null }, cv)).toThrow("Fit preview response failed validation");
    try {
      deriveFitReport({ requirements: [], edit: null }, cv);
    } catch (error) {
      expect(String(error)).not.toContain("stock gaps");
      expect(String(error)).not.toContain(cv.slice(0, 24));
    }
  });
});

describe("assessFitPreview", () => {
  it("makes one temperature-0 call and does not trust a free-form score", async () => {
    const calls: Array<unknown> = [];
    const report = await assessFitPreview("Job advert asking for Excel and Power BI dashboards in Accra for a data analyst.", cv, async (prompt, system, options) => {
      calls.push({ prompt, system, options });
      return {
        text: JSON.stringify({
          fitScore: 85,
          missingCount: 0,
          teaser: "Your biggest gap is lack of Power BI experience.",
          requirements: [
            requirement("Excel", "met", "required", "Creating weekly reports in Excel."),
            requirement("Power BI", "missing", "required", "Not shown in the CV."),
          ],
          edit: {
            target: "the weekly sales reporting bullet",
            rewrite: "Created weekly reports in Excel and helped an operations team identify stock gaps.",
          },
        }),
        model: "mock",
      };
    });

    expect(calls).toHaveLength(1);
    const options = (calls[0] as { options: { temperature: number; seed: number; maxTokens: number; jsonSchema: { name: string } }; prompt: string }).options;
    const prompt = (calls[0] as { prompt: string }).prompt;
    expect(options.temperature).toBe(0);
    expect(options.seed).toBe(0);
    expect(options.maxTokens).toBe(1536);
    expect(options.jsonSchema.name).toBe("fit_preview");
    expect(prompt).toContain("Power BI");
    expect(prompt).not.toContain('"fitScore"');
    expect(report.fitScore).toBe(50);
    expect(report.missingCount).toBe(1);
    expect(report.teaser.startsWith("Your biggest gap is Power BI.")).toBe(true);
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("does not log the CV or advert when the model response is unusable", async () => {
    const logs: string[] = [];
    const spies = (["error", "warn", "log", "info"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      }),
    );
    const marker = "UNIQUE_CV_MARKER_stock_gaps";
    const markedCv = `${cv} ${marker}`;
    await expect(assessFitPreview("UNIQUE_JOB_MARKER weekly dashboards for the Accra operations team and their reporting.", markedCv, async () => ({
      text: "not json",
      model: "mock",
    }))).rejects.toThrow("Unparseable preview response");

    try {
      await assessFitPreview("UNIQUE_JOB_MARKER weekly dashboards for the Accra operations team and their reporting.", markedCv, async () => ({
        text: JSON.stringify({ hello: "nope" }),
        model: "mock",
      }));
    } catch (error) {
      expect(String(error)).not.toContain(marker);
      expect(String(error)).not.toContain("UNIQUE_JOB_MARKER");
    }
    expect(logs.join("\n")).not.toContain(marker);
    expect(logs.join("\n")).not.toContain("UNIQUE_JOB_MARKER");
    spies.forEach((spy) => spy.mockRestore());
  });
});

describe("shouldShowFitGap", () => {
  it("shows a teaser or edit even when the count is zero, and hides a real empty match", () => {
    expect(shouldShowFitGap({ missingCount: 0, teaser: "Your biggest gap is Power BI.", edit: null })).toBe(true);
    expect(shouldShowFitGap({ missingCount: 0, teaser: "", edit: { target: "the bullet", rewrite: "Created weekly reports in Excel." } })).toBe(true);
    expect(shouldShowFitGap({ missingCount: 1, teaser: "", edit: null })).toBe(true);
    expect(shouldShowFitGap({ missingCount: 0, teaser: "", edit: null })).toBe(false);
    expect(shouldShowFitGap({ missingCount: 0, teaser: "   ", edit: { target: " ", rewrite: " " } })).toBe(false);
    expect(shouldShowFitGap({
      missingCount: 0,
      teaser: "",
      edit: null,
      suggestion: "If you have used Power BI, add a bullet naming the dashboard and who used it.",
    })).toBe(true);
  });
});

describe("fitReportCopyText", () => {
  it("copies the rewritten bullet when an edit is present", () => {
    const result = {
      fitScore: 75,
      verdict: "Good Fit",
      teaser: "Your biggest gap is Power BI.",
      edit: { target: "the weekly reporting bullet", rewrite: "Created weekly reports in Excel and wrote SQL queries against sales data." },
      suggestion: "If you have used Power BI, add a bullet naming the dashboard and who used it.",
    };
    expect(fitReportCopyText(result)).toBe("Created weekly reports in Excel and wrote SQL queries against sales data.");
    expect(fitReportCopyLabel(result)).toBe("Copy rewrite");
    expect(fitReportCopyText(result)).not.toContain(cv);
  });

  it("copies the next step when the edit is null, otherwise the report summary", () => {
    const withSuggestion = {
      fitScore: 75,
      verdict: "Good Fit",
      teaser: "Your biggest gap is Power BI.",
      edit: null,
      suggestion: "If you have used Power BI, add a bullet naming the dashboard and who used it.",
    };
    expect(fitReportCopyText(withSuggestion)).toBe("If you have used Power BI, add a bullet naming the dashboard and who used it.");
    expect(fitReportCopyLabel(withSuggestion)).toBe("Copy next step");

    const summaryOnly = {
      fitScore: 100,
      verdict: "Strong Match",
      teaser: "",
      edit: null,
      suggestion: null,
    };
    expect(fitReportCopyText(summaryOnly)).toBe("100% estimated fit. Strong Match");
    expect(fitReportCopyLabel(summaryOnly)).toBe("Copy summary");

    const teaserOnly = {
      fitScore: 62,
      verdict: "Good Fit",
      teaser: "Your biggest gap is Power BI.",
      edit: { target: " ", rewrite: " " },
      suggestion: "  ",
    };
    expect(fitReportCopyText(teaserOnly)).toBe("62% estimated fit. Good Fit. Your biggest gap is Power BI.");
    expect(fitReportCopyLabel(teaserOnly)).toBe("Copy summary");
  });
});

describe("fit preview eval", () => {
  it("records score variance and field contradictions before, and none after", () => {
    const results = runMockEval();
    const analyst = results.find((result) => result.id === "analyst-gap");
    const covered = results.find((result) => result.id === "support-covered");
    const partial = results.find((result) => result.id === "tools-partial");
    expect(analyst?.before.scores).toEqual([85, 85, 75, 75, 75]);
    expect(analyst?.before.range).toBe(10);
    expect(analyst?.before.consistentRuns).toBe(3);
    expect(analyst?.after.scores).toEqual([75, 75, 75, 75, 75]);
    expect(analyst?.after.range).toBe(0);
    expect(analyst?.after.stdev).toBe(0);
    expect(analyst?.after.consistentRuns).toBe(5);
    expect(analyst?.afterReport.missingCount).toBe(1);
    expect(analyst?.afterReport.teaser.startsWith("Your biggest gap is Power BI.")).toBe(true);
    expect(covered?.after.scores).toEqual([100, 100, 100, 100, 100]);
    expect(covered?.afterReport.missingCount).toBe(0);
    expect(covered?.afterReport.teaser).toBe("");
    expect(covered?.afterReport.edit).toBeNull();
    expect(partial?.afterReport.fitScore).toBe(57);
    expect(partial?.afterReport.missingCount).toBe(2);
    expect(results.every((result) => result.after.range === 0 && result.after.consistentRuns === 5)).toBe(true);
    expect(results.reduce((sum, result) => sum + result.before.consistentRuns, 0)).toBe(11);
    expect(analyst?.jitter.range).toBeGreaterThan(0);
    expect(analyst?.jitter.consistentRuns).toBe(5);
    const audit = normalizeLegacyFitPreview({
      fitScore: 85,
      verdict: "Good Match",
      matchedSkills: ["Excel"],
      missingCount: 0,
      teaser: "Your biggest gap is lack of Power BI experience.",
    });
    expect(audit.fitScore).toBe(85);
    expect(audit.missingCount).toBe(0);
    expect(legacyFieldsAgree(audit)).toBe(false);
    expect(formatMockEval(results)).toContain("source: mock");
  });
});

describe("buildFitPreviewPrompt", () => {
  it("does not ask the model to invent the score", () => {
    const prompt = buildFitPreviewPrompt("x".repeat(6000), "y".repeat(9000));
    expect(prompt).not.toContain('"fitScore"');
    expect(prompt).toContain("x".repeat(5000));
    expect(prompt).not.toContain("x".repeat(5001));
    expect(prompt).toContain("y".repeat(8000));
    expect(prompt).not.toContain("y".repeat(8001));
    expect(prompt).toContain("Do not change a number into a word");
    expect(prompt).toContain("Do not append a department, project, or other setting");
    expect(prompt).toContain("set edit to null");
    expect(prompt).toContain('leading "a" or "an"');
    expect(prompt).toContain("Nice to have");
  });
});

const analystCv = "Analyst with experience analysing sales data, writing SQL queries and creating weekly reports in Excel. I also helped an operations team use the numbers to identify stock gaps across retail sites. Prepared 3 weekly sales reports in Excel for the retail team.";

function analystModel(edit: FitModelOutput["edit"]): FitModelOutput {
  return {
    requirements: [
      requirement("Excel", "met", "required", "Creating weekly reports in Excel."),
      requirement("SQL", "met", "required", "Writing SQL queries."),
      requirement("Weekly reporting", "met", "required", "Prepared 3 weekly sales reports."),
      requirement("Power BI", "missing", "required", "The CV shows Excel reports and SQL queries, not Power BI."),
    ],
    edit,
  };
}

describe("isStyleOnlyRewrite", () => {
  it("rejects a number-word swap and a close reword that adds nothing from the CV", () => {
    const target = "Prepared 3 weekly sales reports in Excel for the retail team.";
    expect(isStyleOnlyRewrite(target, "Prepared three weekly sales reports in Excel for the retail team.", analystCv)).toBe(true);
    const plainCv = "Analyst with experience analysing sales data, writing SQL queries and creating weekly reports in Excel. I also helped an operations team use the numbers to identify stock gaps across retail sites.";
    expect(isStyleOnlyRewrite(
      "Analysed sales data for 3 retail regions and wrote weekly Excel reports.",
      "Reviewed sales data for three retail regions and prepared weekly Excel reports.",
      plainCv,
    )).toBe(true);
    expect(isStyleOnlyRewrite(target, target, analystCv)).toBe(true);
  });

  it("keeps a rewrite that adds a tool or result already written elsewhere in the CV", () => {
    expect(isStyleOnlyRewrite(
      "Prepared 3 weekly sales reports in Excel for the retail team.",
      "Prepared 3 weekly sales reports in Excel for the retail team from SQL queries, which the operations team used to identify stock gaps.",
      analystCv,
    )).toBe(false);
  });
});

const kwameAdvert = `Junior Data Analyst, Accra
We are hiring a junior data analyst to support our finance and operations teams. You will clean and analyse business data, build reports and dashboards, and present findings to managers.
Must have: SQL for querying databases, advanced Microsoft Excel (pivot tables, lookups), Power BI for dashboards, and Python for data cleaning.
Bachelor's degree in statistics, computer science, or a related field. Fresh graduates are welcome to apply.`;

const kwameCv = `Kwame Boateng
Kumasi, Ghana
Recent graduate, BSc Statistics, Kwame Nkrumah University of Science and Technology (KNUST), 2026
National Service Personnel, Statistics Department, KNUST, 2025 to 2026
Cleaned survey data for departmental research projects using Excel.
Wrote SQL queries to pull student records from the department database and prepared monthly summary tables.
Built pivot tables and used VLOOKUP to reconcile attendance records.
Final year project: analysed household expenditure data from 400 survey responses using Excel and SQL.
Skills: Microsoft Excel, SQL, data cleaning, report writing.`;

const kwameSqlBullet = "Wrote SQL queries to pull student records from the department database and prepared monthly summary tables.";
const kwamePivotBullet = "Built pivot tables and used VLOOKUP to reconcile attendance records.";
const kwamePowerBiSuggestion = "If you have used Power BI, add a bullet naming the dashboard and who used it.";

function kwameModel(edit: FitModelOutput["edit"]): FitModelOutput {
  return {
    requirements: [
      requirement("SQL for querying databases", "met", "required", "Wrote SQL queries."),
      requirement("advanced Microsoft Excel (pivot tables, lookups)", "met", "required", "Built pivot tables and used VLOOKUP."),
      requirement("Power BI for dashboards", "missing", "required", "The CV does not mention it."),
      requirement("Python for data cleaning", "missing", "required", "The CV does not mention it."),
      requirement("Bachelor's degree in statistics, computer science, or a related field", "met", "required", "BSc Statistics."),
    ],
    edit,
  };
}

describe("junior analyst filler edits", () => {
  it("drops a SQL rewrite that only appends departmental reporting", () => {
    const rewrite = "Wrote SQL queries to pull student records from the department database and prepared monthly summary tables for departmental reporting.";
    expect(isStyleOnlyRewrite(kwameSqlBullet, rewrite, kwameCv)).toBe(true);

    const report = scoreRequirements(kwameModel({ target: kwameSqlBullet, rewrite }), kwameCv, kwameAdvert);
    expect(report.fitScore).toBe(60);
    expect(report.verdict).toBe("Good Fit");
    expect(report.missingCount).toBe(2);
    expect(report.teaser.startsWith("Your biggest gap is Power BI for dashboards.")).toBe(true);
    expect(report.edit).toBeNull();
    expect(report.suggestion).toBe(kwamePowerBiSuggestion);
    expect(report.teaser).not.toMatch(/Python/i);
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("drops a pivot-table rewrite that only appends departmental research projects", () => {
    const rewrite = "Built pivot tables and used VLOOKUP to reconcile attendance records for departmental research projects.";
    expect(isStyleOnlyRewrite(kwamePivotBullet, rewrite, kwameCv)).toBe(true);

    const report = scoreRequirements(kwameModel({ target: kwamePivotBullet, rewrite }), kwameCv, kwameAdvert);
    expect(report.fitScore).toBe(60);
    expect(report.missingCount).toBe(2);
    expect(report.edit).toBeNull();
    expect(report.suggestion).toBe(kwamePowerBiSuggestion);
    expect(`${report.edit?.rewrite ?? ""} ${report.suggestion ?? ""}`).not.toMatch(/\bPython\b/);
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("keeps a rewrite that brings Excel, already named on the CV, into the SQL bullet", () => {
    const rewrite = "Wrote SQL queries to pull student records from the department database and prepared monthly summary tables in Excel.";
    expect(isStyleOnlyRewrite(kwameSqlBullet, rewrite, kwameCv)).toBe(false);

    const report = scoreRequirements(kwameModel({ target: kwameSqlBullet, rewrite }), kwameCv, kwameAdvert);
    expect(report.fitScore).toBe(60);
    expect(report.edit).toEqual({ target: kwameSqlBullet, rewrite });
    expect(report.edit?.rewrite).toContain("Excel");
    expect(report.edit?.rewrite).not.toMatch(/Power BI|Python/i);
    expect(report.suggestion).toBeNull();
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("keeps a rewrite that adds the 400 survey responses already stated in the CV", () => {
    const rewrite = "Wrote SQL queries to pull student records from the department database, analysed household expenditure data from 400 survey responses, and prepared monthly summary tables.";
    const report = scoreRequirements(kwameModel({ target: kwameSqlBullet, rewrite }), kwameCv, kwameAdvert);
    expect(report.edit?.rewrite).toContain("400 survey responses");
    expect(report.edit?.rewrite).not.toMatch(/Power BI|Python/i);
    expect(report.suggestion).toBeNull();
    expect(reportFieldsAgree(report)).toBe(true);
  });
});

describe("fit edit fallback", () => {
  it("replaces a style-only rewrite with an honest suggestion", () => {
    const report = deriveFitReport(analystModel({
      target: "Prepared 3 weekly sales reports in Excel for the retail team.",
      rewrite: "Prepared three weekly sales reports in Excel for the retail team.",
    }), analystCv);
    expect(report.edit).toBeNull();
    expect(report.suggestion).toBe("If you have used Power BI, add a bullet naming the dashboard and who used it.");
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("replaces an invented tool or number with the same suggestion", () => {
    const inventedTool = deriveFitReport(analystModel({
      target: "Prepared 3 weekly sales reports in Excel for the retail team.",
      rewrite: "Prepared 3 weekly Power BI dashboards for the retail team.",
    }), analystCv);
    expect(inventedTool.edit).toBeNull();
    expect(inventedTool.suggestion).toBe(honestEditSuggestion("Power BI"));

    const inventedNumber = deriveFitReport(analystModel({
      target: "creating weekly reports in Excel",
      rewrite: "creating weekly reports in Excel and raised sales by 40%",
    }), analystCv);
    expect(inventedNumber.edit).toBeNull();
    expect(inventedNumber.suggestion).toContain("Power BI");
  });

  it("returns a suggestion when the model has no edit, and nothing when the CV already covers the role", () => {
    const gap = deriveFitReport(analystModel(null), analystCv);
    expect(gap.edit).toBeNull();
    expect(gap.suggestion).toBe("If you have used Power BI, add a bullet naming the dashboard and who used it.");

    const covered = scoreRequirements({
      requirements: [requirement("Excel", "met"), requirement("SQL", "met")],
      edit: null,
    }, analystCv);
    expect(covered.edit).toBeNull();
    expect(covered.suggestion).toBeNull();
    expect(honestEditSuggestion("Django")).toBe("If you have used Django, add a bullet naming what you did with it and who it was for.");
  });
});

describe("mocked sample pairs", () => {
  it("returns one useful edit and two honest suggestions without calling a provider", () => {
    const useful = deriveFitReport(analystModel({
      target: "creating weekly reports in Excel",
      rewrite: "creating weekly reports in Excel from SQL queries, which an operations team used to identify stock gaps across retail sites",
    }), analystCv);
    const styleOnly = deriveFitReport(analystModel({
      target: "Prepared 3 weekly sales reports in Excel for the retail team.",
      rewrite: "Prepared three weekly sales reports in Excel for the retail team.",
    }), analystCv);
    const unsupported = deriveFitReport(analystModel({
      target: "Prepared 3 weekly sales reports in Excel for the retail team.",
      rewrite: "Built Power BI dashboards that lifted weekly sales by 40%.",
    }), analystCv);

    expect(useful.edit).toEqual({
      target: "creating weekly reports in Excel",
      rewrite: "creating weekly reports in Excel from SQL queries, which an operations team used to identify stock gaps across retail sites",
    });
    expect(useful.suggestion).toBeNull();
    expect(styleOnly).toMatchObject({
      edit: null,
      suggestion: "If you have used Power BI, add a bullet naming the dashboard and who used it.",
    });
    expect(unsupported).toMatchObject({
      edit: null,
      suggestion: "If you have used Power BI, add a bullet naming the dashboard and who used it.",
    });
  });
});

const supportAdvert = `Customer Support Officer, Accra
We need someone who can answer customer questions by email and phone, keep accurate records in a spreadsheet, and explain mobile money issues clearly. Must have: written English, Microsoft Excel, and experience handling customer complaints. Nice to have: a customer ticket tool.`;

const supportCv = `Ama Mensah
Customer service assistant, Accra, 2023 to 2025
Answered customer calls and emails at a retail shop. Kept a daily Excel sheet of complaints and followed up until they were closed. Explained payment delays to customers, including mobile money transfers that had not arrived.
Skills: written English, Excel, customer complaints.`;

const supportMobileMoney = "Explained payment delays to customers, including mobile money transfers that had not arrived.";

function supportModel(edit: FitModelOutput["edit"], requirementName = "customer ticket tool"): FitModelOutput {
  return {
    requirements: [
      requirement("written English", "met", "required", "Skills include written English."),
      requirement("Microsoft Excel", "met", "required", "Kept a daily Excel sheet."),
      requirement("handling customer complaints", "met", "required", "Followed up complaints until they were closed."),
      requirement("answering customer questions by email and phone", "met", "required", "Answered customer calls and emails."),
      requirement("keep accurate records in a spreadsheet", "met", "required", "Kept a daily Excel sheet of complaints."),
      requirement(requirementName, "missing", "preferred", "No ticket tool mentioned"),
    ],
    edit,
  };
}

describe("customer support nice-to-have", () => {
  it("keeps the 91% score and replaces the ungrammatical biggest-gap wording", () => {
    const logs: string[] = [];
    const spies = (["error", "warn", "log", "info"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      }),
    );
    const report = scoreRequirements(supportModel(null), supportCv, supportAdvert);
    spies.forEach((spy) => spy.mockRestore());

    expect(report.fitScore).toBe(91);
    expect(report.verdict).toBe("Strong Match");
    expect(report.missingCount).toBe(1);
    expect(report.matchedSkills).toEqual([
      "written English",
      "Microsoft Excel",
      "handling customer complaints",
      "answering customer questions by email and phone",
    ]);
    expect(report.teaser).toBe("The advert lists a customer ticket tool as nice to have, not as a must-have. The CV does not mention it.");
    expect(report.teaser).not.toMatch(/biggest gap/i);
    expect(report.teaser).not.toContain("No ticket tool mentioned");
    expect(report.edit).toBeNull();
    expect(report.suggestion).toBe(`Your CV already shows: "${supportMobileMoney}" If you have used a customer ticket tool, name the tool you used, what you tracked, and who it was for. If you have not, do not add it just to improve a score.`);
    const quoted = report.suggestion?.match(/Your CV already shows: "([^"]+)"/)?.[1] ?? "";
    expect(supportCv.replace(/\s+/g, " ")).toContain(quoted.replace(/[.!?]+$/, ""));
    expect(report.suggestion).not.toContain("Ama Mensah");
    expect(report.suggestion).not.toMatch(/add a customer ticket tool/i);
    expect(reportFieldsAgree(report)).toBe(true);
    expect(logs.join("\n")).not.toContain("Ama Mensah");
    expect(logs.join("\n")).not.toContain("mobile money");
  });

  it("still names the advert phrase when the model keeps the nice-to-have label", () => {
    const report = scoreRequirements(supportModel(null, "Nice to have: a customer ticket tool"), supportCv, supportAdvert);
    expect(report.fitScore).toBe(91);
    expect(report.teaser).toBe("The advert lists a customer ticket tool as nice to have, not as a must-have. The CV does not mention it.");
    expect(report.suggestion).toContain("If you have used a customer ticket tool");
    expect(report.suggestion).not.toContain("Nice to have: a customer");
  });

  it("does not quote unrelated CV lines when the advert is not available", () => {
    const report = scoreRequirements(supportModel(null), supportCv);
    expect(report.fitScore).toBe(91);
    expect(report.teaser).toContain("a customer ticket tool");
    expect(report.teaser).not.toMatch(/biggest gap/i);
    expect(report.suggestion).not.toContain("mobile money");
    expect(report.suggestion).toContain("If you have not, do not add it just to improve a score.");
  });

  it("drops a rewrite that claims the missing tool and keeps one that only uses the CV", () => {
    const invented = scoreRequirements(supportModel({
      target: "Answered customer calls and emails at a retail shop.",
      rewrite: "Answered customer calls in a customer ticket tool and explained mobile money transfers.",
    }), supportCv, supportAdvert);
    expect(invented.edit).toBeNull();
    expect(invented.suggestion).toContain(supportMobileMoney);
    expect(invented.suggestion).toContain("If you have not, do not add it just to improve a score.");

    const grounded = scoreRequirements(supportModel({
      target: "Answered customer calls and emails at a retail shop.",
      rewrite: "Answered customer calls and emails at a retail shop and explained mobile money transfers that had not arrived.",
    }), supportCv, supportAdvert);
    expect(grounded.fitScore).toBe(91);
    expect(grounded.edit?.rewrite).toContain("mobile money transfers");
    expect(grounded.edit?.rewrite).not.toMatch(/ticket/i);
    expect(grounded.suggestion).toBeNull();
    expect(grounded.teaser).not.toMatch(/biggest gap/i);
    expect(`${grounded.teaser} ${grounded.edit?.rewrite}`).toContain("mobile money");
  });

  it("mentions mobile money in the gap text when the kept edit does not", () => {
    const report = scoreRequirements(supportModel({
      target: "Answered customer calls and emails at a retail shop.",
      rewrite: "Answered customer calls and emails at a retail shop and kept a daily Excel sheet of complaints until they were closed.",
    }), supportCv, supportAdvert);
    expect(report.edit?.rewrite).not.toContain("mobile money");
    expect(report.suggestion).toBeNull();
    expect(report.teaser).toContain(supportMobileMoney);
    expect(report.teaser).toContain("nice to have");
    expect(report.teaser).not.toMatch(/biggest gap/i);
    expect(supportCv.replace(/\s+/g, " ")).toContain(supportMobileMoney);
  });

  it("derives the same wording from a mocked provider response without logging the paste", async () => {
    const logs: string[] = [];
    const spies = (["error", "warn", "log", "info"] as const).map((method) =>
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logs.push(args.map(String).join(" "));
      }),
    );
    const report = await assessFitPreview(supportAdvert, supportCv, async () => ({
      text: JSON.stringify(supportModel(null)),
      model: "mock",
    }));
    spies.forEach((spy) => spy.mockRestore());

    expect(report.fitScore).toBe(91);
    expect(report.verdict).toBe("Strong Match");
    expect(report.teaser).toBe("The advert lists a customer ticket tool as nice to have, not as a must-have. The CV does not mention it.");
    expect(report.suggestion).toContain(supportMobileMoney);
    expect(report.suggestion).toContain("do not add it just to improve a score");
    expect(logs.join("\n")).not.toContain(supportMobileMoney);
    expect(logs.join("\n")).not.toContain("customer ticket tool");
  });
});

const retailQuote = "Answered customer calls and emails at a retail shop";

const analystAdvert = `Junior Data Analyst, Accra
Must have: SQL, advanced Excel, and Power BI for dashboards. Build weekly sales reports for the regional team and explain the numbers in review meetings.
Nice to have: Python. A related statistics degree is welcome.`;

const skillsLine = "Skills: Microsoft Excel, SQL, data cleaning, report writing.";

const knustCv = `KNUST BSc Statistics, Accra
${skillsLine}
Wrote SQL queries for course projects and cleaned weekly tables in Excel. Prepared short summaries for a student data club.`;

function supportWithoutTicket(): FitModelOutput {
  return {
    requirements: supportModel(null).requirements.filter((item) => item.requirement !== "customer ticket tool"),
    edit: null,
  };
}

describe("gap evidence stays plain English", () => {
  it("does not paste a quoted CV line into a missing nice-to-have", () => {
    const model = supportModel(null);
    model.requirements = model.requirements.map((item) =>
      item.requirement === "customer ticket tool" ? { ...item, evidence: retailQuote } : item,
    );
    const report = scoreRequirements(model, supportCv, supportAdvert);

    expect(report.fitScore).toBe(91);
    expect(report.missingCount).toBe(1);
    expect(report.teaser).toBe("The advert lists a customer ticket tool as nice to have, not as a must-have. The CV does not mention it.");
    expect(report.teaser.endsWith(".")).toBe(true);
    expect(report.teaser).not.toContain(retailQuote);
    expect(report.teaser).not.toContain("Answered customer");
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("does not paste a skills list into a missing must-have, which still outranks a nice-to-have", () => {
    const report = scoreRequirements({
      requirements: [
        requirement("SQL", "met", "required", "Wrote SQL queries."),
        requirement("advanced Excel", "met", "required", "cleaned weekly tables in Excel."),
        requirement("Power BI for dashboards", "missing", "required", skillsLine),
      ],
      edit: null,
    }, knustCv, analystAdvert);

    expect(report.fitScore).toBe(57);
    expect(report.verdict).toBe("Partial Match");
    expect(report.missingCount).toBe(2);
    expect(report.teaser).toBe("Your biggest gap is Power BI for dashboards. The CV does not mention it.");
    expect(report.teaser).not.toContain("Skills:");
    expect(report.teaser).not.toContain("data cleaning");
    expect(report.teaser).not.toContain("report writing");
    expect(report.teaser).not.toMatch(/Python/);
    expect(report.teaser.startsWith("Your biggest gap is ")).toBe(true);
    expect(report.suggestion).toBe("If you have used Power BI, add a bullet naming the dashboard and who used it.");
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("does not paste a quoted CV sentence into a missing must-have", () => {
    const quoted = "Wrote SQL queries for course projects and cleaned weekly tables in Excel.";
    const report = scoreRequirements({
      requirements: [
        requirement("SQL", "met", "required", "Wrote SQL queries."),
        requirement("Power BI for dashboards", "missing", "required", quoted),
      ],
      edit: null,
    }, knustCv, "Junior Data Analyst, Accra. Must have: SQL and Power BI for dashboards. You will build weekly sales reports for the regional team and explain the numbers in review meetings.");

    expect(report.teaser).toBe("Your biggest gap is Power BI for dashboards. The CV does not mention it.");
    expect(report.teaser).not.toContain("Wrote SQL queries");
    expect(report.missingCount).toBe(1);
    expect(reportFieldsAgree(report)).toBe(true);
  });
});

describe("explicit nice-to-have the model omitted", () => {
  const absence = "The advert lists a customer ticket tool as nice to have, not as a must-have. The CV does not mention it.";
  const adverts = [
    supportAdvert,
    supportAdvert.replace("Nice to have: a customer ticket tool.", "Preferred: a customer ticket tool."),
    supportAdvert.replace("Nice to have: a customer ticket tool.", "Experience with a customer ticket tool is a nice to have."),
  ];

  it("surfaces the gap when the CV does not mention it", async () => {
    for (const advert of adverts) {
      const report = scoreRequirements(supportWithoutTicket(), supportCv, advert);
      expect(report.fitScore).toBe(91);
      expect(report.verdict).toBe("Strong Match");
      expect(report.missingCount).toBe(1);
      expect(report.teaser).toBe(absence);
      expect(report.suggestion).toContain("If you have used a customer ticket tool");
      expect(report.suggestion).toContain("If you have not, do not add it just to improve a score.");
      expect(reportFieldsAgree(report)).toBe(true);
    }

    const fromProvider = await assessFitPreview(adverts[2], supportCv, async () => ({
      text: JSON.stringify(supportWithoutTicket()),
      model: "mock",
    }));
    expect(fromProvider.fitScore).toBe(91);
    expect(fromProvider.missingCount).toBe(1);
    expect(fromProvider.teaser).toBe(absence);
    expect(fromProvider.suggestion).not.toMatch(/zendesk|freshdesk/i);
    expect(reportFieldsAgree(fromProvider)).toBe(true);
  });

  it("does not flag the gap when the CV already shows it", () => {
    const coveredCv = `${supportCv}\nUsed a customer ticket tool to log each complaint until it was closed.`;
    for (const advert of adverts) {
      const report = scoreRequirements(supportWithoutTicket(), coveredCv, advert);
      expect(report.fitScore).toBe(100);
      expect(report.missingCount).toBe(0);
      expect(report.teaser).toBe("");
      expect(report.suggestion).toBeNull();
      expect(report.edit).toBeNull();
      expect(reportFieldsAgree(report)).toBe(true);
    }
  });
});
