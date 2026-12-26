import { describe, expect, it } from "vitest";
import { buildFitPreviewPrompt, reportFieldsAgree, scoreRequirements, type FitModelOutput } from "./fit-preview";

const juniorAdvert = `Junior Data Analyst, Accra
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

const supportAdvert = `Customer Support Officer, Accra
We need someone who can answer customer questions by email and phone, keep accurate records in a spreadsheet, and explain mobile money issues clearly. Must have: written English, Microsoft Excel, and experience handling customer complaints. Nice to have: a customer ticket tool.`;

const amaCv = `Ama Mensah
Customer service assistant, Accra, 2023 to 2025
Answered customer calls and emails at a retail shop. Kept a daily Excel sheet of complaints and followed up until they were closed. Explained payment delays to customers, including mobile money transfers that had not arrived.
Skills: written English, Excel, customer complaints.`;

function requirement(
  requirementName: string,
  status: "met" | "missing",
  importance: "required" | "preferred" = "required",
  evidence = "Shown in the CV.",
): FitModelOutput["requirements"][number] {
  return { requirement: requirementName, status, importance, evidence };
}

function juniorAnalystRequirements(): FitModelOutput["requirements"] {
  return [
    requirement("SQL for querying databases", "met", "required", "Wrote SQL queries."),
    requirement("advanced Microsoft Excel (pivot tables, lookups)", "met", "required", "Built pivot tables and used VLOOKUP."),
    requirement("Power BI for dashboards", "missing", "required", "The CV does not mention it."),
    requirement("Python for data cleaning", "missing", "required", "The CV does not mention it."),
    requirement("Bachelor's degree in statistics, computer science, or a related field", "met", "required", "BSc Statistics."),
  ];
}

function supportModel(): FitModelOutput {
  return {
    requirements: [
      requirement("written English", "met", "required", "Skills include written English."),
      requirement("Microsoft Excel", "met", "required", "Kept a daily Excel sheet."),
      requirement("handling customer complaints", "met", "required", "Followed up complaints until they were closed."),
      requirement("answering customer questions by email and phone", "met", "required", "Answered customer calls and emails."),
      requirement("keep accurate records in a spreadsheet", "met", "required", "Kept a daily Excel sheet of complaints."),
      requirement("customer ticket tool", "missing", "preferred", "The CV does not mention it."),
    ],
    edit: null,
  };
}

describe("eligibility notes stay out of the fit score", () => {
  it("keeps the junior analyst score at 60% when the model adds a met junior-level eligibility note", () => {
    const typical = scoreRequirements({ requirements: juniorAnalystRequirements(), edit: null }, kwameCv, juniorAdvert);
    const swung = scoreRequirements({
      requirements: [
        ...juniorAnalystRequirements(),
        requirement("a junior level (fresh graduates are welcome)", "met", "required", "Recent graduate."),
      ],
      edit: null,
    }, kwameCv, juniorAdvert);

    expect(typical.fitScore).toBe(60);
    expect(typical.verdict).toBe("Good Fit");
    expect(typical.missingCount).toBe(2);
    expect(typical.matchedSkills).toEqual([
      "SQL for querying databases",
      "advanced Microsoft Excel (pivot tables, lookups)",
      "Bachelor's degree in statistics, computer science, or a related field",
    ]);

    expect(swung.fitScore).toBe(60);
    expect(swung.verdict).toBe("Good Fit");
    expect(swung.missingCount).toBe(2);
    expect(swung.matchedSkills).toEqual(typical.matchedSkills);
    expect(swung.matchedSkills.join(" ")).not.toMatch(/junior level|fresh graduates/i);
    expect(swung.teaser.startsWith("Your biggest gap is Power BI for dashboards.")).toBe(true);
    expect(reportFieldsAgree(swung)).toBe(true);
  });

  it("does not lower the score when the same eligibility note is marked missing", () => {
    const report = scoreRequirements({
      requirements: [
        ...juniorAnalystRequirements(),
        requirement("Fresh graduates are welcome to apply", "missing", "required", "The CV does not mention it."),
      ],
      edit: null,
    }, kwameCv, juniorAdvert);

    expect(report.fitScore).toBe(60);
    expect(report.missingCount).toBe(2);
    expect(report.teaser).not.toMatch(/fresh graduates/i);
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("still scores a real years bar instead of treating it as eligibility", () => {
    const report = scoreRequirements({
      requirements: [
        requirement("SQL for querying databases", "met", "required", "Wrote SQL queries."),
        requirement("2 years of SQL", "missing", "required", "The CV does not show 2 years of SQL."),
        requirement("Power BI for dashboards", "missing", "required", "The CV does not mention it."),
      ],
      edit: null,
    }, kwameCv, juniorAdvert);

    expect(report.matchedSkills).toEqual(["SQL for querying databases"]);
    expect(report.missingCount).toBe(2);
    expect(report.fitScore).toBe(33);
    expect(report.teaser).toMatch(/2 years of SQL/i);
  });

  it("keeps named CV skills matched and does not invent Power BI or Python", () => {
    const report = scoreRequirements({
      requirements: [
        requirement("SQL for querying databases", "met", "required", "Wrote SQL queries."),
        requirement("Microsoft Excel", "met", "required", "Skills include Microsoft Excel."),
        requirement("Power BI for dashboards", "missing", "required", "The CV does not mention it."),
        requirement("Python for data cleaning", "missing", "required", "The CV does not mention it."),
        requirement("a junior level (fresh graduates are welcome)", "met", "required", "Recent graduate."),
      ],
      edit: null,
    }, kwameCv, juniorAdvert);

    expect(report.matchedSkills).toEqual([
      "SQL for querying databases",
      "Microsoft Excel",
    ]);
    expect(report.matchedSkills.join(" ")).not.toMatch(/Power BI|Python|junior level|fresh graduates/i);
    expect(report.missingCount).toBe(2);
    expect(report.fitScore).toBe(50);
  });
});

describe("preserved customer-support fit check", () => {
  it("keeps Ama Mensah at 91% Strong Match with written English matched and the ticket tool as a nice-to-have", () => {
    const report = scoreRequirements(supportModel(), amaCv, supportAdvert);

    expect(report.fitScore).toBe(91);
    expect(report.verdict).toBe("Strong Match");
    expect(report.matchedSkills).toContain("written English");
    expect(report.missingCount).toBe(1);
    expect(report.teaser).toBe("The advert lists a customer ticket tool as nice to have, not as a must-have. The CV does not mention it.");
    expect(report.teaser).not.toMatch(/biggest gap/i);
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("still recovers written English when the model marks it missing", () => {
    const model = supportModel();
    model.requirements[0] = requirement("written English", "missing", "required", "The CV does not mention written English.");
    const report = scoreRequirements(model, amaCv, supportAdvert);

    expect(report.fitScore).toBe(91);
    expect(report.verdict).toBe("Strong Match");
    expect(report.matchedSkills).toContain("written English");
    expect(report.missingCount).toBe(1);
    expect(report.teaser).toContain("a customer ticket tool");
    expect(report.teaser).not.toMatch(/biggest gap/i);
  });
});

describe("buildFitPreviewPrompt eligibility reminder", () => {
  it("tells the model not to list eligibility notes as requirements", () => {
    const prompt = buildFitPreviewPrompt(juniorAdvert, kwameCv);
    expect(prompt).toContain("Do not list eligibility notes");
    expect(prompt).toContain("fresh graduates are welcome");
    expect(prompt).not.toContain('"fitScore"');
  });
});
