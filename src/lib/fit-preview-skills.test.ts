import { describe, expect, it } from "vitest";
import { buildFitPreviewPrompt, reportFieldsAgree, scoreRequirements, type FitModelOutput } from "./fit-preview";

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

function supportModelWithMissingEnglish(): FitModelOutput {
  return {
    requirements: [
      requirement("written English", "missing", "required", "The CV does not mention written English."),
      requirement("Microsoft Excel", "met", "required", "Kept a daily Excel sheet."),
      requirement("handling customer complaints", "met", "required", "Followed up complaints until they were closed."),
      requirement("answering customer questions by email and phone", "met", "required", "Answered customer calls and emails."),
      requirement("keep accurate records in a spreadsheet", "met", "required", "Kept a daily Excel sheet of complaints."),
      requirement("customer ticket tool", "missing", "preferred", "The CV does not mention it."),
    ],
    edit: null,
  };
}

describe("explicit CV skill mentions", () => {
  it("does not mark written English missing when Ama Mensah's Skills line names it", () => {
    const report = scoreRequirements(supportModelWithMissingEnglish(), amaCv, supportAdvert);

    expect(report.matchedSkills).toContain("written English");
    expect(report.missingCount).toBe(1);
    expect(report.fitScore).toBe(91);
    expect(report.verdict).toBe("Strong Match");
    expect(report.teaser).toBe("The advert lists a customer ticket tool as nice to have, not as a must-have. The CV does not mention it.");
    expect(report.teaser).not.toMatch(/written English/i);
    expect(report.teaser).not.toMatch(/biggest gap/i);
    expect(report.teaser).not.toContain("Skills:");
    expect(report.teaser).not.toContain("customer complaints");
    expect(report.suggestion).toContain("If you have used a customer ticket tool");
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("still treats Strong written English as named when the CV lists written English", () => {
    const model = supportModelWithMissingEnglish();
    model.requirements[0] = requirement("Strong written English", "missing", "required", "The CV does not mention written English.");
    const report = scoreRequirements(model, amaCv, supportAdvert);

    expect(report.matchedSkills).toContain("Strong written English");
    expect(report.missingCount).toBe(1);
    expect(report.fitScore).toBe(91);
    expect(report.teaser).toContain("a customer ticket tool");
    expect(report.teaser).not.toMatch(/biggest gap/i);
  });

  it("matches skills case-insensitively and ignores punctuation on the Skills line", () => {
    const punctuatedCv = `${amaCv.replace("Skills: written English, Excel, customer complaints.", "Skills: SQL, Microsoft Excel, written English.")}`;
    const report = scoreRequirements({
      requirements: [
        requirement("Written English", "missing", "required", "The CV does not mention written English."),
        requirement("SQL", "missing", "required", "The CV does not mention SQL."),
        requirement("Microsoft Excel", "missing", "required", "The CV does not mention Excel."),
        requirement("customer ticket tool", "missing", "preferred", "The CV does not mention it."),
      ],
      edit: null,
    }, punctuatedCv, supportAdvert);

    expect(report.matchedSkills).toEqual(["Written English", "SQL", "Microsoft Excel"]);
    expect(report.missingCount).toBe(1);
    expect(report.teaser).toContain("a customer ticket tool");
    expect(report.teaser).not.toMatch(/Written English|SQL|Excel/);
    expect(report.fitScore).toBe(86);
  });
});

describe("generic words and absent tools stay missing", () => {
  const genericCv = `Support assistant in Accra.
Worked with the team to support customers. Strong experience answering questions at work.
Skills: experience, support, team, work, ability, strong, skills.`;

  it.each(["experience", "strong", "support", "team", "work", "ability", "skills"])(
    "does not upgrade the generic requirement %s",
    (name) => {
      const report = scoreRequirements({
        requirements: [
          requirement(name, "missing", "required", `The CV does not mention ${name}.`),
          requirement("Zendesk", "missing", "required", "The CV does not mention Zendesk."),
        ],
        edit: null,
      }, genericCv, "Customer Support Officer. Must have: experience, strong support, and Zendesk.");

      expect(report.matchedSkills).not.toContain(name);
      expect(report.missingCount).toBe(2);
      expect(report.fitScore).toBe(0);
      expect(report.teaser.toLowerCase()).toContain(`your biggest gap is ${name}`);
    },
  );

  it.each(["Zendesk", "Power BI", "Python"])(
    "does not upgrade the absent tool %s",
    (tool) => {
      const report = scoreRequirements({
        requirements: [
          requirement("written English", "met", "required", "Skills include written English."),
          requirement(tool, "missing", "required", `The CV does not mention ${tool}.`),
        ],
        edit: null,
      }, amaCv);

      expect(report.matchedSkills).toEqual(["written English"]);
      expect(report.matchedSkills).not.toContain(tool);
      expect(report.missingCount).toBe(1);
      expect(report.teaser.startsWith(`Your biggest gap is ${tool}.`)).toBe(true);
      expect(report.teaser).not.toContain("Skills:");
      expect(report.fitScore).toBe(50);
    },
  );

  it("does not upgrade a years requirement when the CV only names the skill", () => {
    const report = scoreRequirements({
      requirements: [
        requirement("Python", "met", "required", "Skills include Python."),
        requirement("5 years of Python", "missing", "required", "The CV does not show 5 years of Python."),
      ],
      edit: null,
    }, "Analyst in Accra. Skills: Python, Excel.", "Data Analyst. Must have: 5 years of Python.");

    expect(report.matchedSkills).toEqual(["Python"]);
    expect(report.missingCount).toBe(1);
    expect(report.teaser.startsWith("Your biggest gap is 5 years of Python.")).toBe(true);
    expect(report.fitScore).toBe(50);
  });

  it("does not treat a customer mention as a customer ticket tool", () => {
    const report = scoreRequirements({
      requirements: [
        requirement("written English", "met", "required", "Skills include written English."),
        requirement("a customer ticket tool", "missing", "preferred", "The CV does not mention it."),
      ],
      edit: null,
    }, amaCv, supportAdvert);

    expect(report.missingCount).toBe(1);
    expect(report.matchedSkills).toEqual(["written English"]);
    expect(report.teaser).toContain("a customer ticket tool");
    expect(report.fitScore).toBe(67);
  });
});

describe("buildFitPreviewPrompt skills reminder", () => {
  it("tells the model to read the Skills line and every CV section before marking a gap", () => {
    const prompt = buildFitPreviewPrompt(supportAdvert, amaCv);
    expect(prompt).toContain("Skills line");
    expect(prompt).toContain("every other section of the CV");
    expect(prompt).toContain("before marking any requirement missing");
    expect(prompt).toContain("Skills: written English, Excel, customer complaints.");
  });
});

const juniorAnalystAdvert = `Junior Data Analyst, Accra
Requirements:
- SQL
- Advanced Microsoft Excel
- Power BI
- Python
- A related bachelor's degree
Fresh graduates are welcome to apply.`;

const kwameCv = `Kwame Boateng
BSc Statistics, KNUST
Statistics Department, KNUST, 2025 to 2026
Cleaned survey data for departmental research projects using Excel.
Wrote SQL queries to pull student records from the department database and prepared monthly summary tables.
Built pivot tables and used VLOOKUP to reconcile attendance records.
Skills: SQL, Excel, pivot tables, VLOOKUP.`;

function analystRequirements(excelStatus: "met" | "missing"): FitModelOutput {
  return {
    requirements: [
      requirement("SQL", "met", "required", "Wrote SQL queries to pull student records."),
      requirement(
        "Advanced Microsoft Excel",
        excelStatus,
        "required",
        excelStatus === "met"
          ? "Built pivot tables and used VLOOKUP."
          : "The CV does not mention advanced Microsoft Excel.",
      ),
      requirement("Power BI", "missing", "required", "The CV does not mention Power BI."),
      requirement("Python", "missing", "required", "The CV does not mention Python."),
      requirement("A related bachelor's degree", "met", "required", "BSc Statistics, KNUST."),
    ],
    edit: null,
  };
}

describe("advanced Excel evidence on the junior analyst CV", () => {
  it("keeps the same 60% Good Fit whether the model marks advanced Excel met or missing", () => {
    const markedMet = scoreRequirements(analystRequirements("met"), kwameCv, juniorAnalystAdvert);
    const markedMissing = scoreRequirements(analystRequirements("missing"), kwameCv, juniorAnalystAdvert);

    for (const report of [markedMet, markedMissing]) {
      expect(report.fitScore).toBe(60);
      expect(report.verdict).toBe("Good Fit");
      expect(report.matchedSkills).toEqual(["SQL", "Advanced Microsoft Excel", "A related bachelor's degree"]);
      expect(report.matchedSkills).not.toContain("Power BI");
      expect(report.matchedSkills).not.toContain("Python");
      expect(report.missingCount).toBe(2);
      expect(report.teaser.startsWith("Your biggest gap is Power BI.")).toBe(true);
      expect(report.teaser).not.toMatch(/does not mention advanced Microsoft Excel/i);
      expect(report.teaser).not.toMatch(/Excel/i);
      expect(reportFieldsAgree(report)).toBe(true);
    }

    expect(markedMissing).toEqual(markedMet);
  });

  it("recovers advanced Excel when the model copies the skill as Microsoft Excel", () => {
    const model = analystRequirements("missing");
    model.requirements[1] = requirement("Microsoft Excel", "missing", "required", "The CV does not mention advanced Microsoft Excel.");
    const report = scoreRequirements(model, kwameCv, juniorAnalystAdvert);

    expect(report.fitScore).toBe(60);
    expect(report.verdict).toBe("Good Fit");
    expect(report.matchedSkills).toContain("Microsoft Excel");
    expect(report.matchedSkills).not.toContain("Power BI");
    expect(report.matchedSkills).not.toContain("Python");
    expect(report.teaser).not.toMatch(/does not mention advanced Microsoft Excel/i);
    expect(reportFieldsAgree(report)).toBe(true);
  });

  it("does not treat a CV that only lists Excel as advanced Excel", () => {
    const listedOnlyCv = `Ama Owusu
Records assistant, Accra, 2024 to 2025
Updated weekly attendance lists for the school office.
Skills: Excel.`;
    const report = scoreRequirements({
      requirements: [
        requirement("SQL", "met", "required", "Shown in the CV."),
        requirement("Advanced Microsoft Excel", "missing", "required", "The CV does not mention advanced Microsoft Excel."),
        requirement("Power BI", "missing", "required", "The CV does not mention Power BI."),
        requirement("Python", "missing", "required", "The CV does not mention Python."),
        requirement("A related bachelor's degree", "missing", "required", "The CV does not mention a related bachelor's degree."),
      ],
      edit: null,
    }, listedOnlyCv, juniorAnalystAdvert);

    expect(report.matchedSkills).toEqual(["SQL"]);
    expect(report.matchedSkills).not.toContain("Advanced Microsoft Excel");
    expect(report.fitScore).toBe(20);
    expect(report.teaser.startsWith("Your biggest gap is Advanced Microsoft Excel.")).toBe(true);
  });

  it("still leaves a years bar missing when the CV shows Excel work but no years", () => {
    const report = scoreRequirements({
      requirements: [
        requirement("SQL", "met", "required", "Wrote SQL queries."),
        requirement("5 years of Excel", "missing", "required", "The CV does not show 5 years of Excel."),
      ],
      edit: null,
    }, kwameCv, "Data Analyst. Must have: SQL and 5 years of Excel.");

    expect(report.matchedSkills).toEqual(["SQL"]);
    expect(report.missingCount).toBe(1);
    expect(report.teaser.startsWith("Your biggest gap is 5 years of Excel.")).toBe(true);
    expect(report.fitScore).toBe(50);
  });
});
