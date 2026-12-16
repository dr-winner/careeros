import { extractJsonObject, generateWithFallback } from "../src/lib/ai";
import { hasAiProviderConfigured } from "../src/lib/env";
import { reportFieldsAgree } from "../src/lib/fit-preview";
import { assessFitPreview } from "../src/lib/fit-preview-run";
import {
  formatMockEval,
  legacyFieldsAgree,
  normalizeLegacyFitPreview,
  runMockEval,
  scoreSpread,
  type ScoreSpread,
} from "../src/lib/fit-preview-eval";

const LIVE_SAMPLES = [
  {
    id: "analyst-gap",
    jobText: "Data Analyst, Accra. Build and present weekly KPI dashboards using Excel, SQL and Power BI. Clean incoming sales data and explain the results to the regional operations team. Required: Excel, SQL, and Power BI. Preferred: stakeholder presentations.",
    cvText: "Analyst with experience analysing sales data, writing SQL queries and creating weekly reports in Excel. I also helped an operations team use the numbers to identify stock gaps across retail sites. I presented those weekly reports in team meetings.",
  },
  {
    id: "support-covered",
    jobText: "Customer Support Associate. Answer customer email in Zendesk, write clear help-centre articles in English, and stay calm with frustrated callers. Required: customer support and Zendesk. Preferred: written English.",
    cvText: "Support specialist in Accra. Answered customer email in Zendesk, wrote weekly help-centre articles, and kept a calm tone with frustrated callers. Two years on the inbox for a retail company.",
  },
  {
    id: "tools-partial",
    jobText: "Backend developer. Required: Python, Django, and PostgreSQL. Preferred: AWS. You will maintain internal tools and fix production bugs for an operations team in Accra.",
    cvText: "Software developer. Built internal tools in Python and queried PostgreSQL databases for the operations team. Shipped bug fixes on a small internal codebase hosted by the company. No cloud certificate.",
  },
];

function formatSpread(label: string, spread: ScoreSpread, extra = ""): string {
  return `  ${label} scores [${spread.scores.join(", ")}] range ${spread.range} mean ${spread.mean.toFixed(2)} population stdev ${spread.stdev.toFixed(2)} consistent ${spread.consistentRuns}/${spread.runs}${extra}`;
}

async function runLive(): Promise<boolean> {
  console.log("\nsource: live provider (keys were present; one call per run, no CV text printed)");
  let afterOk = true;
  for (const sample of LIVE_SAMPLES) {
    const beforeReports = [];
    const afterReports = [];
    for (let run = 0; run < 5; run++) {
      const legacyPrompt = `You are scoring how well a candidate's CV fits a job advert.

JOB ADVERT:
${sample.jobText}

CANDIDATE CV:
${sample.cvText}

Return ONLY JSON:
{
  "fitScore": <integer 0-100, honest assessment considering skills, seniority and domain — not keyword overlap>,
  "verdict": "<3-4 word verdict, e.g. 'Strong Match' or 'Stretch Role'>",
  "matchedSkills": ["<up to 4 skills the CV genuinely shows that this job needs>"],
  "missingCount": <integer: how many important requirements the CV does NOT clearly show>,
  "teaser": "<one sentence naming the SINGLE biggest gap, phrased to be useful but incomplete, e.g. 'Your biggest gap is hands-on experience with paid ad campaigns.'>"
}`;
      const legacy = await generateWithFallback(
        legacyPrompt,
        "You are a precise career-fit scoring engine. Return ONLY valid JSON. Be honest — do not inflate scores.",
        { maxTokens: 600, temperature: 0.2, json: true },
      );
      const legacyJson = extractJsonObject(legacy.text);
      if (!legacyJson) throw new Error("Live legacy response was not JSON");
      beforeReports.push(normalizeLegacyFitPreview(legacyJson));

      afterReports.push(await assessFitPreview(sample.jobText, sample.cvText));
    }
    const before = scoreSpread(beforeReports.map((report) => report.fitScore), beforeReports.filter(legacyFieldsAgree).length);
    const after = scoreSpread(afterReports.map((report) => report.fitScore), afterReports.filter(reportFieldsAgree).length);
    if (after.consistentRuns !== after.runs) afterOk = false;
    console.log(sample.id);
    console.log(formatSpread("before", before));
    console.log(formatSpread("after ", after, ` verdict ${afterReports[0].verdict} missing ${afterReports[0].missingCount}`));
  }
  return afterOk;
}

async function main() {
  const mock = runMockEval();
  console.log(formatMockEval(mock));
  if (!hasAiProviderConfigured()) {
    console.log("\nLive model calls: not run. No GROQ_API_KEY, TOKENROUTER_API_KEY, or OPENAI_API_KEY in the environment. The numbers above are from the mocked provider.");
    const afterConsistent = mock.every((result) => result.after.consistentRuns === result.after.runs && result.after.range === 0);
    if (!afterConsistent) process.exitCode = 1;
    return;
  }
  const afterOk = await runLive();
  if (!afterOk) process.exitCode = 1;
}

main().catch((error) => {
  console.error("eval failed:", error instanceof Error ? error.name : "unknown");
  process.exitCode = 1;
});
