import { deriveFitReport, reportFieldsAgree, type FitModelOutput, type FitPreviewReport } from "./fit-preview";

// Scripted provider outputs for the eval. "Before" replays the old free-form
// contract (the model invented the score, the count, and the teaser separately).
// "After" returns one requirement list and lets deriveFitReport compute the rest.
// These are fixtures, not live model responses.

export type LegacyPreview = {
  fitScore: number;
  verdict: string;
  matchedSkills: string[];
  missingCount: number;
  teaser: string;
};

export type ScoreSpread = {
  scores: number[];
  min: number;
  max: number;
  range: number;
  mean: number;
  stdev: number;
  consistentRuns: number;
  runs: number;
};

type Sample = {
  id: string;
  cvText: string;
  model: FitModelOutput;
  legacy: LegacyPreview[];
};

const analystCv = "Analyst with experience analysing sales data, writing SQL queries and creating weekly reports in Excel. I also helped an operations team use the numbers to identify stock gaps across retail sites.";
const supportCv = "Support specialist in Accra. Answered customer email in Zendesk, wrote weekly help-centre articles, and kept a calm tone with frustrated callers.";
const toolsCv = "Software developer. Built internal tools in Python and queried PostgreSQL databases for the operations team. Shipped bug fixes on a small internal codebase hosted by the company.";

const SAMPLES: Sample[] = [
  {
    id: "analyst-gap",
    cvText: analystCv,
    model: {
      requirements: [
        { requirement: "Excel", status: "met", evidence: "Creating weekly reports in Excel.", importance: "required" },
        { requirement: "SQL", status: "met", evidence: "Writing SQL queries.", importance: "required" },
        { requirement: "Weekly reporting", status: "met", evidence: "Creating weekly reports.", importance: "required" },
        { requirement: "Power BI", status: "missing", evidence: "The CV shows Excel reports and SQL queries, not Power BI.", importance: "required" },
      ],
      edit: {
        target: "the weekly sales reporting bullet",
        rewrite: "Created weekly reports in Excel from SQL queries and helped an operations team identify stock gaps across retail sites.",
      },
    },
    legacy: [
      { fitScore: 85, verdict: "Good Match", matchedSkills: ["Excel", "SQL"], missingCount: 0, teaser: "Your biggest gap is lack of Power BI experience." },
      { fitScore: 85, verdict: "Good Match", matchedSkills: ["Excel", "SQL"], missingCount: 0, teaser: "Your biggest gap is lack of Power BI experience." },
      { fitScore: 75, verdict: "Good Fit", matchedSkills: ["Excel", "SQL"], missingCount: 1, teaser: "Your biggest gap is Power BI dashboards." },
      { fitScore: 75, verdict: "Good Fit", matchedSkills: ["Excel", "SQL"], missingCount: 1, teaser: "Your biggest gap is Power BI dashboards." },
      { fitScore: 75, verdict: "Good Fit", matchedSkills: ["Excel", "SQL"], missingCount: 1, teaser: "Your biggest gap is Power BI dashboards." },
    ],
  },
  {
    id: "support-covered",
    cvText: supportCv,
    model: {
      requirements: [
        { requirement: "Customer support", status: "met", evidence: "Support specialist answering customer email.", importance: "required" },
        { requirement: "Zendesk", status: "met", evidence: "Answered customer email in Zendesk.", importance: "required" },
        { requirement: "Written English", status: "met", evidence: "Wrote weekly help-centre articles.", importance: "preferred" },
      ],
      edit: null,
    },
    legacy: [
      { fitScore: 95, verdict: "Strong Match", matchedSkills: ["Zendesk"], missingCount: 0, teaser: "" },
      { fitScore: 90, verdict: "Strong Match", matchedSkills: ["Zendesk"], missingCount: 0, teaser: "" },
      { fitScore: 88, verdict: "Good Fit", matchedSkills: ["Zendesk"], missingCount: 1, teaser: "Your biggest gap is lack of Zendesk experience." },
      { fitScore: 92, verdict: "Strong Match", matchedSkills: ["Zendesk"], missingCount: 0, teaser: "Your biggest gap is Zendesk." },
      { fitScore: 80, verdict: "Strong Match", matchedSkills: ["Zendesk"], missingCount: 0, teaser: "" },
    ],
  },
  {
    id: "tools-partial",
    cvText: toolsCv,
    model: {
      requirements: [
        { requirement: "Python", status: "met", evidence: "Built internal tools in Python.", importance: "required" },
        { requirement: "Django", status: "missing", evidence: "Not shown in the CV.", importance: "required" },
        { requirement: "PostgreSQL", status: "met", evidence: "Queried PostgreSQL databases.", importance: "required" },
        { requirement: "AWS", status: "missing", evidence: "Not shown in the CV.", importance: "preferred" },
      ],
      edit: {
        target: "the internal tools bullet",
        rewrite: "Built internal tools in Python and queried PostgreSQL databases for the operations team.",
      },
    },
    legacy: [
      { fitScore: 60, verdict: "Good Fit", matchedSkills: ["Python"], missingCount: 1, teaser: "Your biggest gap is Django." },
      { fitScore: 40, verdict: "Partial Match", matchedSkills: ["Python"], missingCount: 3, teaser: "Your biggest gap is Django and AWS." },
      { fitScore: 55, verdict: "Partial Match", matchedSkills: ["Python"], missingCount: 0, teaser: "Your biggest gap is lack of AWS experience." },
      { fitScore: 48, verdict: "Partial Match", matchedSkills: ["Python", "PostgreSQL"], missingCount: 2, teaser: "Your biggest gap is Django." },
      { fitScore: 70, verdict: "Good Fit", matchedSkills: ["Python"], missingCount: 0, teaser: "" },
    ],
  },
];

export function normalizeLegacyFitPreview(result: Record<string, unknown>): LegacyPreview {
  const matchedRaw = result.matchedSkills;
  const matchedSkills = (
    Array.isArray(matchedRaw)
      ? matchedRaw.filter((skill): skill is string => typeof skill === "string")
      : typeof matchedRaw === "string" && matchedRaw.trim()
        ? [matchedRaw.trim()]
        : []
  ).slice(0, 4);

  return {
    fitScore: Math.min(100, Math.max(0, Math.round(Number(result.fitScore) || 0))),
    verdict: String(result.verdict || "Assessment Ready").slice(0, 40),
    matchedSkills,
    missingCount: Math.min(15, Math.max(0, Math.round(Number(result.missingCount) || 0))),
    teaser: String(result.teaser || "").slice(0, 200),
  };
}

export function legacyFieldsAgree(report: Pick<LegacyPreview, "missingCount" | "teaser">): boolean {
  const claimsGap = /biggest gap|lack of|not shown|doesn't show|does not show|missing/i.test(report.teaser);
  if (report.missingCount === 0) return !claimsGap;
  return report.teaser.trim().length > 0;
}

export function scoreSpread(scores: number[], consistentRuns: number): ScoreSpread {
  const mean = scores.reduce((sum, score) => sum + score, 0) / scores.length;
  const variance = scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / scores.length;
  return {
    scores,
    min: Math.min(...scores),
    max: Math.max(...scores),
    range: Math.max(...scores) - Math.min(...scores),
    mean,
    stdev: Math.sqrt(variance),
    consistentRuns,
    runs: scores.length,
  };
}

function spreadFrom<T extends { fitScore: number }>(reports: T[], agrees: (report: T) => boolean): ScoreSpread {
  return scoreSpread(reports.map((report) => report.fitScore), reports.filter(agrees).length);
}

export type MockSampleResult = {
  id: string;
  before: ScoreSpread;
  after: ScoreSpread;
  afterReport: FitPreviewReport;
  jitter: ScoreSpread;
};

export function runMockEval(): MockSampleResult[] {
  return SAMPLES.map((sample) => {
    const before = sample.legacy.map((payload) => normalizeLegacyFitPreview(payload));
    const after = Array.from({ length: 5 }, () => deriveFitReport(sample.model, sample.cvText));
    const jitter = Array.from({ length: 5 }, (_, run) => {
      if (run !== 4 || sample.id !== "analyst-gap") return deriveFitReport(sample.model, sample.cvText);
      // Excel is named in the analyst CV, so a false missing is recovered.
      // Flip weekly reporting, which the CV does not name as that phrase.
      const requirements = sample.model.requirements.map((requirement) =>
        requirement.requirement === "Weekly reporting" ? { ...requirement, status: "missing" as const } : requirement,
      );
      return deriveFitReport({ ...sample.model, requirements }, sample.cvText);
    });
    return {
      id: sample.id,
      before: spreadFrom(before, legacyFieldsAgree),
      after: spreadFrom(after, reportFieldsAgree),
      afterReport: after[0],
      jitter: spreadFrom(jitter, reportFieldsAgree),
    };
  });
}

function round(value: number): string {
  return value.toFixed(2);
}

export function formatMockEval(results: MockSampleResult[]): string {
  const lines = [
    "source: mock (no provider API key in the environment)",
    "runs: 3 fictional CV/advert pairs × 5",
    "before: legacy normalizer on scripted free-form scores (reproduces the live audit's 85 vs 75 split and the gap/count contradiction)",
    "after: deriveFitReport on a stable requirement list (temperature 0 contract)",
    "",
  ];
  for (const result of results) {
    lines.push(`${result.id}`);
    lines.push(`  before scores [${result.before.scores.join(", ")}] range ${result.before.range} mean ${round(result.before.mean)} population stdev ${round(result.before.stdev)} consistent ${result.before.consistentRuns}/${result.before.runs}`);
    lines.push(`  after  scores [${result.after.scores.join(", ")}] range ${result.after.range} mean ${round(result.after.mean)} population stdev ${round(result.after.stdev)} consistent ${result.after.consistentRuns}/${result.after.runs} verdict ${result.afterReport.verdict} missing ${result.afterReport.missingCount} edit ${result.afterReport.edit ? "yes" : "no"}`);
    lines.push(`  jitter scores [${result.jitter.scores.join(", ")}] range ${result.jitter.range} consistent ${result.jitter.consistentRuns}/${result.jitter.runs}`);
  }
  const beforeConsistent = results.reduce((sum, result) => sum + result.before.consistentRuns, 0);
  const afterConsistent = results.reduce((sum, result) => sum + result.after.consistentRuns, 0);
  const runs = results.reduce((sum, result) => sum + result.before.runs, 0);
  lines.push("");
  lines.push(`field consistency before ${beforeConsistent}/${runs}, after ${afterConsistent}/${runs}`);
  return lines.join("\n");
}
