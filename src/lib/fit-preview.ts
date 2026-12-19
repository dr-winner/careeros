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
          requirement: { type: "string", description: "Short phrase copied from the advert. Keep a leading a or an when the advert uses one." },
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

const RELEVANCE_STOP = new Set([
  "able", "also", "any", "are", "been", "but", "can", "clearly", "good", "have",
  "job", "must", "need", "nice", "our", "over", "role", "someone", "team", "them",
  "they", "was", "well", "were", "will", "work", "year", "years", "you", "your",
]);

function cleanRequirement(name: string): string {
  return name.replace(/^(?:nice to have|must[- ]have|required|preferred|essential)\s*:\s*/i, "").trim();
}

function findPhrase(haystack: string, needle: string): number {
  const source = haystack.toLowerCase();
  const target = needle.trim().toLowerCase();
  if (target.length < 3) return -1;
  let from = 0;
  while (from <= source.length - target.length) {
    const index = source.indexOf(target, from);
    if (index < 0) return -1;
    const before = index === 0 ? "" : source[index - 1];
    const after = source[index + target.length] ?? "";
    if ((!before || !/[a-z0-9]/i.test(before)) && (!after || !/[a-z0-9]/i.test(after))) return index;
    from = index + target.length;
  }
  return -1;
}

/** The advert's own wording when we can find it, including a leading article. */
function phraseFromAdvert(requirement: string, jobText: string): string | null {
  if (!jobText.trim()) return null;
  const index = findPhrase(jobText, requirement);
  if (index < 0) return null;
  const prefix = jobText.slice(Math.max(0, index - 8), index);
  const article = prefix.match(/\b(a|an|the)\s+$/i);
  const start = article ? index - article[0].length : index;
  const phrase = jobText.slice(start, index + requirement.trim().length).replace(/\s+/g, " ").trim();
  return phrase || null;
}

function withArticle(name: string): string {
  const trimmed = name.trim();
  if (!trimmed || /^(a|an|the)\b/i.test(trimmed) || /[A-Z]/.test(trimmed) || /^[a-z]+ing\b/.test(trimmed)) return trimmed;
  if (trimmed.split(/\s+/).length < 2) return trimmed;
  return `${/^[aeiou]/i.test(trimmed) ? "an" : "a"} ${trimmed}`;
}

function requirementPhrase(name: string, jobText: string): string {
  const cleaned = cleanRequirement(name);
  return clip(phraseFromAdvert(cleaned, jobText) ?? withArticle(cleaned), 80);
}

function readsAsSkillName(phrase: string): boolean {
  if (/^(a|an|the)\b/i.test(phrase)) return false;
  return phrase.split(/\s+/).filter(Boolean).length === 1 || /[A-Z]/.test(phrase);
}

function stemToken(token: string): string {
  if (token.length > 5 && token.endsWith("ing")) return token.slice(0, -3);
  if (token.length > 4 && token.endsWith("ed")) return token.slice(0, -2);
  if (token.length > 4 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1);
  return token;
}

function relevanceTokens(text: string): string[] {
  return distinctiveTokens(text)
    .map(stemToken)
    .filter((token) => token.length >= 4 && !RELEVANCE_STOP.has(token));
}

function cvSentences(cvText: string): string[] {
  return cvText
    .split(/\n+|(?<=[.!?])\s+/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter((part) => part.length >= 40 && part.length <= 240);
}

/**
 * A CV sentence that shares advert terms the chips and the gap do not already
 * name. Returned only as a substring of the CV.
 */
function relevantCvSentence(cvText: string, jobText: string, coveredText: string): string | null {
  if (!jobText.trim() || !cvText.trim()) return null;
  const covered = new Set(relevanceTokens(coveredText));
  const job = new Set(relevanceTokens(jobText).filter((token) => !covered.has(token)));
  if (job.size === 0) return null;
  const flatCv = cvText.replace(/\s+/g, " ");
  let best: { sentence: string; score: number } | null = null;
  for (const sentence of cvSentences(cvText)) {
    if (!flatCv.includes(sentence)) continue;
    const tokens = [...new Set(relevanceTokens(sentence).filter((token) => job.has(token)))];
    if (tokens.length < 2) continue;
    const score = tokens.reduce((sum, token) => sum + token.length, 0);
    if (!best || score > best.score) best = { sentence, score };
  }
  return best?.sentence ?? null;
}

function sharesRelevantExperience(text: string, sentence: string): boolean {
  const have = new Set(relevanceTokens(text));
  let shared = 0;
  for (const token of new Set(relevanceTokens(sentence))) if (have.has(token)) shared += 1;
  return shared >= 2;
}

function evidenceCitesCv(evidence: string, cvText: string): boolean {
  const cv = new Set(relevanceTokens(cvText));
  return relevanceTokens(evidence).filter((token) => cv.has(token)).length >= 2;
}

function groundedSuggestion(phrase: string, cvSentence: string | null): string {
  const ask = /\btool\b/i.test(phrase)
    ? "name the tool you used, what you tracked, and who it was for"
    : "name what you did with it and who it was for";
  const advice = `If you have used ${phrase}, ${ask}. If you have not, do not add it just to improve a score.`;
  if (!cvSentence) return advice;
  const quoted = clip(cvSentence, 180).replace(/[.!?]+$/, "");
  return `Your CV already shows: "${quoted}." ${advice}`;
}

function requiredTeaser(phrase: string, evidence: string): string {
  const lead = `Your biggest gap is ${phrase}.`;
  if (!evidence.trim()) return clip(lead, 200);
  return clip(`${lead} ${evidence.trim()}`, 200);
}

function preferredTeaser(phrase: string, evidence: string, cvText: string, sentence: string | null): string {
  const lead = `The advert lists ${phrase} as nice to have, not as a must-have.`;
  const detail = evidenceCitesCv(evidence, cvText) ? evidence.trim() : "The CV does not mention it.";
  const base = `${lead} ${detail}`;
  if (!sentence) return clip(base, 200);
  const quoted = `The CV does show: "${sentence}"`;
  if (`${base} ${quoted}`.length <= 200) return `${base} ${quoted}`;
  if (`${lead} ${quoted}`.length <= 200) return `${lead} ${quoted}`;
  return clip(base, 200);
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

export function isFitModelOutput(value: Record<string, unknown>): boolean {
  const parsed = fitModelOutputSchema.safeParse(value);
  return parsed.success && parsed.data.requirements.length > 0;
}

export function reportFieldsAgree(report: FitPreviewReport): boolean {
  if (report.verdict !== verdictForScore(report.fitScore)) return false;
  if (report.matchedSkills.length > 4) return false;
  const suggestion = report.suggestion?.trim() ?? "";
  if (report.missingCount === 0) return report.teaser.trim() === "" && report.edit === null && suggestion === "";
  const teaser = report.teaser.trim();
  const namesRequiredGap = teaser.startsWith("Your biggest gap is ");
  const namesPreferredGap = teaser.startsWith("The advert lists ") && /nice to have/i.test(teaser) && !/biggest gap/i.test(teaser);
  if (!namesRequiredGap && !namesPreferredGap) return false;
  const hasEdit = Boolean(report.edit?.target && report.edit.rewrite);
  return hasEdit !== (suggestion.length > 0);
}

/**
 * Required requirements count double, preferred ones once.
 * fitScore is the percent of that weight the CV clearly shows.
 */
export function scoreRequirements(model: FitModelOutput, cvText: string, jobText = ""): FitPreviewReport {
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
  const highlighted = missing.find((requirement) => requirement.importance === "required") ?? missing[0];
  const onlyPreferred = highlighted?.importance === "preferred";
  const phrase = highlighted ? requirementPhrase(highlighted.requirement, jobText) : "";
  const adjacent = highlighted
    ? relevantCvSentence(cvText, jobText, `${matchedSkills.join(" ")} ${highlighted.requirement}`)
    : null;
  const candidate = model.edit;
  const edit = candidate
    && missing.length > 0
    && !editInventsMissing(candidate.rewrite, missing, cvText)
    && !editInventsNumbers(candidate.target, candidate.rewrite, cvText)
    && !isStyleOnlyRewrite(candidate.target, candidate.rewrite, cvText)
    && rewriteAddsCvEvidence(candidate.target, candidate.rewrite, cvText)
    ? candidate
    : null;
  const adjacentInEvidence = Boolean(adjacent && highlighted && sharesRelevantExperience(highlighted.evidence, adjacent));
  const adjacentInEdit = Boolean(adjacent && edit && sharesRelevantExperience(edit.rewrite, adjacent));
  const useGrounded = Boolean(highlighted) && (Boolean(onlyPreferred) || !readsAsSkillName(phrase));
  const suggestion = !edit && highlighted
    ? (useGrounded ? groundedSuggestion(phrase, adjacentInEvidence ? null : adjacent) : honestEditSuggestion(phrase))
    : null;
  const teaserSentence = suggestion || adjacentInEvidence || adjacentInEdit ? null : adjacent;

  return {
    fitScore,
    verdict: verdictForScore(fitScore),
    matchedSkills,
    missingCount: Math.min(15, missing.length),
    teaser: !highlighted
      ? ""
      : onlyPreferred
        ? preferredTeaser(phrase, highlighted.evidence, cvText, teaserSentence)
        : requiredTeaser(phrase, highlighted.evidence),
    edit,
    suggestion,
  };
}

export function deriveFitReport(input: unknown, cvText: string, jobText = ""): FitPreviewReport {
  const parsed = fitModelOutputSchema.safeParse(input);
  if (!parsed.success || parsed.data.requirements.length === 0) {
    throw new Error("Fit preview response failed validation");
  }
  return scoreRequirements(parsed.data, cvText, jobText);
}

export const FIT_PREVIEW_SYSTEM = "You compare a CV with a job advert. Return only JSON matching the schema. Do not score the candidate and do not add fields. Mark a requirement met only when the CV clearly shows it. Never invent employers, tools, dates, metrics, or duties. A rewrite that only rephrases a bullet is useless.";

export function buildFitPreviewPrompt(jobText: string, cvText: string): string {
  return `JOB ADVERT:
${jobText.slice(0, 5000)}

CANDIDATE CV:
${cvText.slice(0, 8000)}

List 4 to 6 concrete requirements from the advert (tools, skills, seniority, domain). Copy each requirement as a short phrase from the advert, and keep a leading "a" or "an" when the advert has one. Do not turn that phrase into a bare skill label. importance is "required" only when the advert marks it must-have, required, or essential. "Nice to have" and "preferred" are "preferred". status is "met" only if the CV clearly shows it, and evidence is a short phrase copied from the CV. status is "missing" when it is not clearly shown, and evidence quotes what the CV shows instead. Do not write only that the requirement is absent.

edit is one useful change, or null. target is an existing sentence copied from the CV. rewrite must do one of these, using only facts already in the CV: (a) speak to the top missing requirement by adding adjacent evidence the CV already states, without claiming that missing skill, tool, or number; or (b) strengthen a requirement the CV already meets by adding scope, a tool, or a result written somewhere else in the CV. Do not change a number into a word, swap synonyms, or tidy grammar. If the CV has no extra fact you can add, set edit to null.`;
}
