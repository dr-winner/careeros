import { z } from "zod";

// The model lists requirements. Score, verdict, gap count, and teaser are
// computed here so they cannot contradict each other, whichever provider
// produced the JSON.

const WEIGHT = { required: 2, preferred: 1 } as const;

export const FIT_PREVIEW_JSON_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    requirements: {
      type: "array",
      description: "4 to 6 concrete requirements taken from the advert.",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          requirement: { type: "string", description: "Short name of one advert requirement." },
          status: { type: "string", enum: ["met", "missing"] },
          evidence: { type: "string", description: "A few words from the CV, or what the CV shows instead." },
          importance: { type: "string", enum: ["required", "preferred"] },
        },
        required: ["requirement", "status", "evidence", "importance"],
      },
    },
    edit: {
      description: "One rewrite of an existing CV bullet, or null when that would invent experience.",
      anyOf: [
        {
          type: "object",
          additionalProperties: false,
          properties: {
            target: { type: "string", description: "The existing CV bullet or section to change." },
            rewrite: { type: "string", description: "That bullet rewritten using only facts already in the CV." },
          },
          required: ["target", "rewrite"],
        },
        { type: "null" },
      ],
    },
  },
  required: ["requirements", "edit"],
};

const requirementSchema = z.object({
  requirement: z.string().trim().transform((value) => clip(value, 120)),
  status: z.enum(["met", "missing"]),
  evidence: z.string().trim().transform((value) => clip(value, 240)),
  importance: z.enum(["required", "preferred"]),
});

const editSchema = z.object({
  target: z.string().trim().transform((value) => clip(value, 160)),
  rewrite: z.string().trim().transform((value) => clip(value, 400)),
});

export const fitModelOutputSchema = z.object({
  requirements: z.array(requirementSchema).min(1).transform((items) => items.filter((item) => item.requirement.length > 0).slice(0, 8)),
  edit: z.union([editSchema, z.null()]).transform((edit) => {
    if (!edit?.target || !edit.rewrite) return null;
    return edit;
  }),
});

export type FitRequirement = z.infer<typeof requirementSchema>;
export type FitEdit = { target: string; rewrite: string };
export type FitPreviewReport = {
  fitScore: number;
  verdict: string;
  matchedSkills: string[];
  missingCount: number;
  teaser: string;
  edit: FitEdit | null;
};

export type FitModelOutput = {
  requirements: FitRequirement[];
  edit: FitEdit | null;
};

function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length <= max ? flat : flat.slice(0, max).trimEnd();
}

export function verdictForScore(score: number): string {
  if (score >= 80) return "Strong Match";
  if (score >= 60) return "Good Fit";
  if (score >= 40) return "Partial Match";
  return "Reach Position";
}

const STOP_WORDS = new Set([
  "and", "the", "with", "for", "from", "your", "that", "this", "into", "using",
  "use", "used", "ability", "strong", "skills", "skill", "experience", "knowledge",
  "hands", "including", "across", "their", "have", "has", "not", "shown",
]);

function distinctiveTokens(phrase: string): string[] {
  return phrase.toLowerCase().match(/[a-z0-9+#.]{3,}/g)?.filter((token) => !STOP_WORDS.has(token)) ?? [];
}

function editInventsMissing(rewrite: string, missing: FitRequirement[], cvText: string): boolean {
  const cv = cvText.toLowerCase();
  const text = rewrite.toLowerCase();
  return missing.some((requirement) => {
    const phrase = requirement.requirement.toLowerCase().replace(/\s+/g, " ").trim();
    if (phrase.length >= 3 && text.includes(phrase) && !cv.includes(phrase)) return true;
    return distinctiveTokens(requirement.requirement).some((token) => text.includes(token) && !cv.includes(token));
  });
}

function teaserFor(requirement: FitRequirement): string {
  const lead = `Your biggest gap is ${clip(requirement.requirement, 80)}.`;
  if (!requirement.evidence) return clip(lead, 200);
  return clip(`${lead} ${requirement.evidence}`, 200);
}

export function isFitModelOutput(value: Record<string, unknown>): boolean {
  const parsed = fitModelOutputSchema.safeParse(value);
  return parsed.success && parsed.data.requirements.length > 0;
}

export function reportFieldsAgree(report: FitPreviewReport): boolean {
  if (report.verdict !== verdictForScore(report.fitScore)) return false;
  if (report.matchedSkills.length > 4) return false;
  if (report.missingCount === 0) return report.teaser.trim() === "" && report.edit === null;
  return report.teaser.startsWith("Your biggest gap is ");
}

/**
 * Required requirements count double, preferred ones once.
 * fitScore is the percent of that weight the CV clearly shows.
 */
export function scoreRequirements(model: FitModelOutput, cvText: string): FitPreviewReport {
  const requirements = model.requirements.slice(0, 8);
  let earned = 0;
  let possible = 0;
  const met: FitRequirement[] = [];
  const missing: FitRequirement[] = [];

  for (const requirement of requirements) {
    const weight = WEIGHT[requirement.importance];
    possible += weight;
    if (requirement.status === "met") {
      earned += weight;
      met.push(requirement);
    } else {
      missing.push(requirement);
    }
  }

  const fitScore = possible === 0
    ? 0
    : Math.min(100, Math.max(0, Math.round((earned / possible) * 100)));
  const matchedSkills = [
    ...met.filter((requirement) => requirement.importance === "required"),
    ...met.filter((requirement) => requirement.importance === "preferred"),
  ].slice(0, 4).map((requirement) => requirement.requirement);
  const biggestGap = missing.find((requirement) => requirement.importance === "required") ?? missing[0];
  const edit = model.edit && missing.length > 0 && !editInventsMissing(model.edit.rewrite, missing, cvText)
    ? model.edit
    : null;

  return {
    fitScore,
    verdict: verdictForScore(fitScore),
    matchedSkills,
    missingCount: Math.min(15, missing.length),
    teaser: biggestGap ? teaserFor(biggestGap) : "",
    edit,
  };
}

export function deriveFitReport(input: unknown, cvText: string): FitPreviewReport {
  const parsed = fitModelOutputSchema.safeParse(input);
  if (!parsed.success || parsed.data.requirements.length === 0) {
    throw new Error("Fit preview response failed validation");
  }
  return scoreRequirements(parsed.data, cvText);
}

export const FIT_PREVIEW_SYSTEM = "You compare a CV with a job advert. Return only JSON matching the schema. Do not score the candidate and do not add fields. Mark a requirement met only when the CV clearly shows it. Never invent employers, tools, dates, metrics, or duties.";

export function buildFitPreviewPrompt(jobText: string, cvText: string): string {
  return `JOB ADVERT:
${jobText.slice(0, 5000)}

CANDIDATE CV:
${cvText.slice(0, 8000)}

List 4 to 6 concrete requirements from the advert (tools, skills, seniority, domain). importance is "required" when the advert marks it must-have or essential, otherwise "preferred". status is "met" only if the CV clearly shows it, and evidence is a short phrase from the CV. status is "missing" when it is not clearly shown, and evidence says what the CV shows instead.

edit is one change, or null. target names an existing CV bullet or section. rewrite is that bullet rewritten using only facts already in the CV. Do not claim a missing requirement, and do not add a tool, employer, metric, or duty that the CV does not already state. If you cannot rewrite without inventing, set edit to null.`;
}
