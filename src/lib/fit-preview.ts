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
      description: "One existing CV sentence with a fact copied from elsewhere in the CV, or null when that would only rephrase or invent.",
      anyOf: [
        {
          type: "object",
          additionalProperties: false,
          properties: {
            target: { type: "string", description: "An existing sentence copied from the CV." },
            rewrite: { type: "string", description: "That sentence plus scope, a tool, or a result already written elsewhere in the CV. Not a paraphrase and not a new number or tool." },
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
  suggestion: string | null;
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

const NUMBER_WORDS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5",
  six: "6", seven: "7", eight: "8", nine: "9", ten: "10",
  eleven: "11", twelve: "12", thirteen: "13", fourteen: "14", fifteen: "15",
  sixteen: "16", seventeen: "17", eighteen: "18", nineteen: "19", twenty: "20",
  thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70",
  eighty: "80", ninety: "90", hundred: "100", thousand: "1000",
};

const STYLE_OVERLAP = 0.8;

function foldNumbers(text: string): string {
  return text.toLowerCase().replace(/\b[a-z]+\b/g, (word) => NUMBER_WORDS[word] ?? word);
}

function evidenceTokens(text: string): string[] {
  const folded = foldNumbers(text);
  const words = folded.match(/[a-z0-9+#.]{3,}/g)?.filter((token) => !STOP_WORDS.has(token) && !/^\d+$/.test(token)) ?? [];
  const numbers = folded.match(/\d+(?:\.\d+)?/g) ?? [];
  return [...words, ...numbers];
}

function tokenSets(target: string, rewrite: string) {
  const targetTokens = [...new Set(evidenceTokens(target))];
  const rewriteTokens = [...new Set(evidenceTokens(rewrite))];
  return { targetSet: new Set(targetTokens), rewriteSet: new Set(rewriteTokens) };
}

function overlapCoefficient(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared++;
  return shared / Math.min(left.size, right.size);
}

function jaccardSimilarity(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 && right.size === 0) return 1;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared++;
  const union = left.size + right.size - shared;
  return union === 0 ? 1 : shared / union;
}

/**
 * A rewrite is style-only when it stays close to the target and adds no fact
 * that already appears elsewhere in the CV. "3" and "three" count as the same token.
 */
export function isStyleOnlyRewrite(target: string, rewrite: string, cvText: string): boolean {
  const { targetSet, rewriteSet } = tokenSets(target, rewrite);
  if (rewriteSet.size === 0) return true;
  const cvSet = new Set(evidenceTokens(cvText));
  const novel = [...rewriteSet].filter((token) => !targetSet.has(token));
  const evidence = novel.filter((token) => cvSet.has(token));
  if (evidence.length > 0) return false;
  if (novel.length === 0) return true;
  return overlapCoefficient(targetSet, rewriteSet) >= STYLE_OVERLAP || jaccardSimilarity(targetSet, rewriteSet) >= 0.72;
}

function rewriteAddsCvEvidence(target: string, rewrite: string, cvText: string): boolean {
  const { targetSet, rewriteSet } = tokenSets(target, rewrite);
  const cvSet = new Set(evidenceTokens(cvText));
  return [...rewriteSet].some((token) => !targetSet.has(token) && cvSet.has(token));
}

function editInventsNumbers(target: string, rewrite: string, cvText: string): boolean {
  const allowed = new Set(evidenceTokens(`${target}\n${cvText}`).filter((token) => /^\d/.test(token)));
  return evidenceTokens(rewrite).some((token) => /^\d/.test(token) && !allowed.has(token));
}

export function honestEditSuggestion(requirement: string): string {
  const name = clip(requirement, 80);
  if (/\bpower\s*bi\b/i.test(name)) {
    return "If you have used Power BI, add a bullet naming the dashboard and who used it.";
  }
  return `If you have used ${name}, add a bullet naming what you did with it and who it was for.`;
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
  const suggestion = report.suggestion?.trim() ?? "";
  if (report.missingCount === 0) return report.teaser.trim() === "" && report.edit === null && suggestion === "";
  if (!report.teaser.startsWith("Your biggest gap is ")) return false;
  const hasEdit = Boolean(report.edit?.target && report.edit.rewrite);
  return hasEdit !== (suggestion.length > 0);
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
  const candidate = model.edit;
  const edit = candidate
    && missing.length > 0
    && !editInventsMissing(candidate.rewrite, missing, cvText)
    && !editInventsNumbers(candidate.target, candidate.rewrite, cvText)
    && !isStyleOnlyRewrite(candidate.target, candidate.rewrite, cvText)
    && rewriteAddsCvEvidence(candidate.target, candidate.rewrite, cvText)
    ? candidate
    : null;
  const suggestion = !edit && biggestGap ? honestEditSuggestion(biggestGap.requirement) : null;

  return {
    fitScore,
    verdict: verdictForScore(fitScore),
    matchedSkills,
    missingCount: Math.min(15, missing.length),
    teaser: biggestGap ? teaserFor(biggestGap) : "",
    edit,
    suggestion,
  };
}

export function deriveFitReport(input: unknown, cvText: string): FitPreviewReport {
  const parsed = fitModelOutputSchema.safeParse(input);
  if (!parsed.success || parsed.data.requirements.length === 0) {
    throw new Error("Fit preview response failed validation");
  }
  return scoreRequirements(parsed.data, cvText);
}

export const FIT_PREVIEW_SYSTEM = "You compare a CV with a job advert. Return only JSON matching the schema. Do not score the candidate and do not add fields. Mark a requirement met only when the CV clearly shows it. Never invent employers, tools, dates, metrics, or duties. A rewrite that only rephrases a bullet is useless.";

export function buildFitPreviewPrompt(jobText: string, cvText: string): string {
  return `JOB ADVERT:
${jobText.slice(0, 5000)}

CANDIDATE CV:
${cvText.slice(0, 8000)}

List 4 to 6 concrete requirements from the advert (tools, skills, seniority, domain). importance is "required" when the advert marks it must-have or essential, otherwise "preferred". status is "met" only if the CV clearly shows it, and evidence is a short phrase from the CV. status is "missing" when it is not clearly shown, and evidence says what the CV shows instead.

edit is one useful change, or null. target is an existing sentence copied from the CV. rewrite must do one of these, using only facts already in the CV: (a) speak to the top missing requirement by adding adjacent evidence the CV already states, without claiming that missing skill, tool, or number; or (b) strengthen a requirement the CV already meets by adding scope, a tool, or a result written somewhere else in the CV. Do not change a number into a word, swap synonyms, or tidy grammar. If the CV has no extra fact you can add, set edit to null.`;
}
