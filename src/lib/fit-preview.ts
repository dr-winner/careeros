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
          evidence: { type: "string", description: "Met: a short phrase copied from the CV. Missing: one short sentence that the CV does not mention it. Not a pasted CV line or skills list." },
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
  // Keep internal dots (node.js) but drop a sentence-final period so "tables."
  // and "tables" count as the same fact.
  const words = folded.match(/[a-z0-9+#.]{3,}/g)
    ?.map((token) => token.replace(/^\.+|\.+$/g, ""))
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token) && !/^\d+$/.test(token)) ?? [];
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

// Setting words copied from another CV line do not make a rewrite useful.
const CONTEXT_EVIDENCE = new Set([
  "department", "departmental", "research", "project", "projects",
  "reporting", "university", "universities", "graduate", "graduates",
  "personnel", "national", "service", "recent",
]);

function isConcreteEvidenceToken(token: string): boolean {
  if (/^\d/.test(token)) return true;
  return !CONTEXT_EVIDENCE.has(token);
}

function addedConcreteCvEvidence(target: string, rewrite: string, cvText: string): string[] {
  const { targetSet, rewriteSet } = tokenSets(target, rewrite);
  const cvSet = new Set(evidenceTokens(cvText));
  return [...rewriteSet].filter((token) => (
    !targetSet.has(token) && cvSet.has(token) && isConcreteEvidenceToken(token)
  ));
}

/**
 * A rewrite is style-only when it stays close to the target and adds no
 * concrete skill, tool, scope, or result already written elsewhere in the CV.
 * "3" and "three" count as the same token. A setting word such as
 * "departmental" is not enough on its own.
 */
export function isStyleOnlyRewrite(target: string, rewrite: string, cvText: string): boolean {
  const { targetSet, rewriteSet } = tokenSets(target, rewrite);
  if (rewriteSet.size === 0) return true;
  if (addedConcreteCvEvidence(target, rewrite, cvText).length > 0) return false;
  const novel = [...rewriteSet].filter((token) => !targetSet.has(token));
  if (novel.length === 0) return true;
  return overlapCoefficient(targetSet, rewriteSet) >= STYLE_OVERLAP || jaccardSimilarity(targetSet, rewriteSet) >= 0.72;
}

function rewriteAddsCvEvidence(target: string, rewrite: string, cvText: string): boolean {
  return addedConcreteCvEvidence(target, rewrite, cvText).length > 0;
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

function explainsGap(evidence: string): boolean {
  return /\b(not|no|without|instead|rather|missing|absent|lacks?|doesn't|does not|isn't|is not|aren't|never|none|didn't|did not)\b/i.test(evidence);
}

function evidenceSnippet(evidence: string): string {
  return evidence
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .replace(/^skills?\s*:\s*/i, "")
    .replace(/[.!?,;:]+$/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Model evidence that is a CV quotation or a skills list, not an explanation
 * of the gap. Overlap with the CV is not enough on its own.
 */
function isRawCvEvidence(evidence: string, cvText: string): boolean {
  const trimmed = evidence.replace(/\s+/g, " ").trim();
  if (!trimmed) return false;
  if (/^skills?\s*:/i.test(trimmed)) return true;
  const cv = cvText.replace(/\s+/g, " ").toLowerCase();
  const snippet = evidenceSnippet(trimmed);
  if (snippet.length >= 12 && cv.includes(snippet)) return true;
  if (explainsGap(trimmed)) return false;
  const parts = snippet.split(",").map((part) => part.trim()).filter((part) => part.length >= 2);
  if (parts.length >= 3 && parts.filter((part) => cv.includes(part)).length / parts.length >= 0.75) return true;
  const words = snippet.split(/[^a-z0-9+#.]+/).filter((word) => word.length >= 3);
  if (words.length < 4 || !cv) return false;
  const hits = words.filter((word) => cv.includes(word)).length;
  return hits / words.length >= 0.75;
}

function ensureSentence(text: string): string {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed || /[.!?]$/.test(trimmed)) return trimmed;
  return `${trimmed}.`;
}

function gapDetail(evidence: string, cvText: string, preferred: boolean): string {
  const cleaned = evidence.replace(/\s+/g, " ").trim();
  if (!cleaned) return preferred ? "The CV does not mention it." : "";
  if (isRawCvEvidence(cleaned, cvText) || (preferred && !evidenceCitesCv(cleaned, cvText))) {
    return "The CV does not mention it.";
  }
  return ensureSentence(cleaned);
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

function requiredTeaser(phrase: string, evidence: string, cvText: string): string {
  const lead = `Your biggest gap is ${phrase}.`;
  const detail = gapDetail(evidence, cvText, false);
  return clip(detail ? `${lead} ${detail}` : lead, 200);
}

function preferredTeaser(phrase: string, evidence: string, cvText: string, sentence: string | null): string {
  const lead = `The advert lists ${phrase} as nice to have, not as a must-have.`;
  const detail = gapDetail(evidence, cvText, true);
  const base = `${lead} ${detail}`;
  if (!sentence) return clip(base, 200);
  const quoted = `The CV does show: "${sentence}"`;
  if (`${base} ${quoted}`.length <= 200) return `${base} ${quoted}`;
  if (`${lead} ${quoted}`.length <= 200) return `${lead} ${quoted}`;
  return clip(base, 200);
}

const PREFERRED_LABEL = /\b(?:nice[\s-]*to[\s-]*have|preferred)(?:\s+(?:skills?|experience|qualifications?|requirements?))?\s*[:\-–—]\s*([^\n]+)/gi;
const REQUIRED_LABEL = /\b(?:must[\s-]*have|required|essential)(?:\s+(?:skills?|experience|qualifications?|requirements?))?\s*[:\-–—]\s*([^\n]+)/gi;
const NICE_TO_HAVE_CLAUSE = /\bis(?:\s+a)?\s+nice[\s-]*to[\s-]*have\b/gi;

function firstClause(value: string): string {
  return (value.split(/[.!?\n]/)[0] ?? "").trim();
}

function cleanPreferredItem(raw: string): string | null {
  let text = firstClause(raw).replace(/^[-*•]\s*/, "").replace(/^(?:and|or)\s+/i, "");
  text = text.replace(/^(?:experience(?:\s+with|\s+in|\s+using)?|knowledge of|familiarity with|proficiency (?:in|with)|ability to(?: use)?)\s+/i, "");
  text = text.replace(/[.!?,;:]+$/g, "").replace(/\s+/g, " ").trim();
  if (text.length < 2 || text.length > 80 || !/[a-z0-9]/i.test(text)) return null;
  return text;
}

function splitPreferredItems(value: string): string[] {
  return firstClause(value).split(/\s*[,;]\s*/).flatMap((part) => {
    const pieces = part.split(/\s+\band\b\s+/i).map((piece) => piece.trim()).filter(Boolean);
    const short = pieces.length > 1 && pieces.every((piece) => piece.split(/\s+/).length <= 4);
    return (short ? pieces : [part]).map((piece) => cleanPreferredItem(piece)).filter((piece): piece is string => piece !== null);
  });
}

function labeledPhrases(jobText: string, pattern: RegExp): string[] {
  const phrases: string[] = [];
  const re = new RegExp(pattern.source, pattern.flags);
  for (const match of jobText.matchAll(re)) {
    phrases.push(...splitPreferredItems(match[1] ?? ""));
  }
  return phrases;
}

function clauseBefore(text: string, index: number): string {
  const sentence = (text.slice(0, index).split(/[\n.!?]/).pop() ?? "").trim();
  if (sentence.length <= 80) return sentence;
  const tail = sentence.split(/[,;]/).pop()?.trim() ?? "";
  return tail.length <= 80 ? tail : "";
}

function clausePhrases(jobText: string): string[] {
  const phrases: string[] = [];
  const re = new RegExp(NICE_TO_HAVE_CLAUSE.source, NICE_TO_HAVE_CLAUSE.flags);
  for (const match of jobText.matchAll(re)) {
    const item = cleanPreferredItem(clauseBefore(jobText, match.index ?? 0));
    if (item) phrases.push(item);
  }
  return phrases;
}

function requirementKey(name: string): string {
  return (cleanPreferredItem(cleanRequirement(name)) ?? cleanRequirement(name))
    .toLowerCase()
    .replace(/^(?:a|an|the)\s+/i, "")
    .replace(/[^a-z0-9+#.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function keysMatch(left: string, right: string): boolean {
  if (!left || !right) return false;
  if (left === right) return true;
  const contains = (needle: string, haystack: string) => new RegExp(`(?:^|\\s)${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`).test(haystack);
  if (contains(left, right) || contains(right, left)) return true;
  const tokens = (value: string) => new Set(value.split(/\s+/).filter((token) => token.length >= 4));
  const a = tokens(left);
  const b = tokens(right);
  if (a.size < 2 || b.size < 2) return false;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared === Math.min(a.size, b.size);
}

function hasConcreteToken(phrase: string): boolean {
  return requirementKey(phrase).split(/\s+/).some((token) => token.length >= 3 && !STOP_WORDS.has(token) && !RELEVANCE_STOP.has(token));
}

function alreadyListed(requirements: FitRequirement[], phrase: string): boolean {
  const key = requirementKey(phrase);
  return requirements.some((requirement) => keysMatch(key, requirementKey(requirement.requirement)));
}

function tokenInCv(cvText: string, token: string): boolean {
  if (findPhrase(cvText, token) >= 0) return true;
  if (token.length > 3 && token.endsWith("s")) return findPhrase(cvText, token.slice(0, -1)) >= 0;
  if (token.length > 3) return findPhrase(cvText, `${token}s`) >= 0;
  return false;
}

function cvShowsPhrase(cvText: string, phrase: string): boolean {
  const key = requirementKey(phrase);
  if (!key) return false;
  if (findPhrase(cvText, key) >= 0) return true;
  const tokens = key.split(/\s+/).filter((token) => token.length >= 3 && !STOP_WORDS.has(token) && !RELEVANCE_STOP.has(token));
  return tokens.length > 0 && tokens.every((token) => tokenInCv(cvText, token));
}

function uniquePhrases(phrases: string[]): string[] {
  const kept: string[] = [];
  for (const phrase of phrases) {
    const key = requirementKey(phrase);
    if (!key) continue;
    if (kept.some((item) => keysMatch(key, requirementKey(item)))) continue;
    kept.push(phrase);
  }
  return kept;
}

// Generic advert words must never count as an explicit skill mention.
const MENTION_STOP = new Set([
  ...STOP_WORDS,
  ...RELEVANCE_STOP,
  "ability", "experience", "skill", "skills", "strong", "support", "team", "work",
  "working", "including", "using", "knowledge", "excellent", "good", "clear",
]);

const VENDOR_PREFIX = /^(?:microsoft|google|amazon|adobe)\s+/i;
const QUALITY_PREFIX = /^(?:(?:strong|excellent|good|solid|clear|effective|proven)\s+)+/i;
const EXPERIENCE_PREFIX = /^(?:experience(?:\s+(?:with|in|using|handling))?|knowledge of|familiarity with|proficiency (?:in|with)|ability to(?: use)?)\s+/i;
const DEPTH_OR_YEARS = /\b(?:\d+\+?\s*years?|advanced|expert|senior|deep|extensive)\b/i;
const YEARS_BAR = /\b\d+\+?\s*years?\b/i;
// Pivot tables and lookup formulas are stronger Excel work than a Skills-line mention.
const EXCEL_DEPTH_EVIDENCE = /\b(?:pivot tables?|vlookup|hlookup|xlookup|index match|macros?|vba|power query)\b/;

function normalizeMentionText(text: string): string {
  return text
    .toLowerCase()
    .replace(/power[\s._-]*bi/g, "power bi")
    .replace(/[^a-z0-9+#]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function mentionHaystack(cvText: string): string {
  const normalized = normalizeMentionText(cvText);
  return normalized ? ` ${normalized} ` : "";
}

function containsMention(haystack: string, phrase: string): boolean {
  const needle = normalizeMentionText(phrase);
  if (!haystack || needle.length < 2) return false;
  return haystack.includes(` ${needle} `);
}

function distinctiveMentionTokens(phrase: string): string[] {
  return normalizeMentionText(phrase)
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !MENTION_STOP.has(token) && !/^\d+$/.test(token));
}

/**
 * Core skill phrase from a requirement. Quality and experience wrappers are
 * removed; generic leftovers such as "experience" or "support" are rejected.
 */
function coreSkillPhrase(requirement: string): string | null {
  let text = cleanRequirement(requirement);
  text = text.replace(QUALITY_PREFIX, "").replace(EXPERIENCE_PREFIX, "").trim();
  text = text.replace(DEPTH_OR_YEARS, " ").replace(/^(?:of|in)\s+/i, "").replace(/\s+/g, " ").trim();
  const key = requirementKey(text) || normalizeMentionText(text);
  if (!key) return null;
  const tokens = key.split(/\s+/).filter(Boolean);
  if (tokens.length === 1 && (tokens[0]!.length < 3 || MENTION_STOP.has(tokens[0]!))) return null;
  if (tokens.length > 1 && distinctiveMentionTokens(key).length === 0) return null;
  return key;
}

function mentionCandidates(requirement: string): string[] {
  const core = coreSkillPhrase(requirement);
  if (!core) return [];
  const candidates = [core];
  const withoutVendor = core.replace(VENDOR_PREFIX, "").trim();
  if (withoutVendor && withoutVendor !== core && distinctiveMentionTokens(withoutVendor).length > 0) {
    candidates.push(withoutVendor);
  }
  // "Power BI for dashboards" still names Power BI; do not peel generic tails
  // such as "tool" off "customer ticket tool".
  const namedTool = core.match(/^(power bi|microsoft excel|google sheets)\b/);
  if (namedTool?.[1] && namedTool[1] !== core) candidates.push(namedTool[1]);
  return [...new Set(candidates)];
}

function cvExplicitlyNamesSkill(cvText: string, requirement: string): boolean {
  const haystack = mentionHaystack(cvText);
  return mentionCandidates(requirement).some((phrase) => containsMention(haystack, phrase));
}

function advertWindowAroundSkill(requirement: string, jobText: string): string | null {
  if (!jobText.trim()) return null;
  const core = coreSkillPhrase(requirement);
  if (!core) return null;
  const advert = normalizeMentionText(jobText);
  const index = advert.indexOf(core);
  if (index < 0) return containsMention(` ${advert} `, core) ? advert : null;
  return advert.slice(Math.max(0, index - 40), index + core.length + 40);
}

function requirementAsksDepth(requirement: string, jobText: string): boolean {
  if (DEPTH_OR_YEARS.test(requirement)) return true;
  const window = advertWindowAroundSkill(requirement, jobText);
  return Boolean(window && DEPTH_OR_YEARS.test(window));
}

function requirementAsksYears(requirement: string, jobText: string): boolean {
  if (YEARS_BAR.test(requirement)) return true;
  const window = advertWindowAroundSkill(requirement, jobText);
  return Boolean(window && YEARS_BAR.test(window));
}

function requirementIsExcel(requirement: string): boolean {
  const core = coreSkillPhrase(requirement);
  return Boolean(core && /(?:^|\s)excel$/.test(core));
}

function cvShowsExcelDepth(cvText: string): boolean {
  return EXCEL_DEPTH_EVIDENCE.test(mentionHaystack(cvText));
}

function cvShowsRequiredDepth(cvText: string, requirement: string, jobText: string): boolean {
  const haystack = mentionHaystack(cvText);
  if (!haystack) return false;
  if (/\b\d+\s*years?\b/.test(haystack) && DEPTH_OR_YEARS.test(requirement)) {
    return cvExplicitlyNamesSkill(cvText, requirement);
  }
  if (/\b(?:advanced|expert|senior|deep|extensive)\b/.test(haystack) && cvExplicitlyNamesSkill(cvText, requirement)) {
    return true;
  }
  // A CV that only lists Excel is not advanced. Pivot tables, VLOOKUP, and
  // similar Excel work are. Years bars still need years on the CV.
  return requirementIsExcel(requirement)
    && !requirementAsksYears(requirement, jobText)
    && cvShowsExcelDepth(cvText)
    && cvExplicitlyNamesSkill(cvText, requirement);
}

function honestMentionEvidence(requirement: string): string {
  const phrase = coreSkillPhrase(requirement) ?? cleanRequirement(requirement);
  return clip(`The CV names ${phrase}.`, 240);
}

/**
 * If the model marks a requirement missing but the CV explicitly names that
 * skill, recover it. Years stay missing unless the CV also shows them. Depth
 * stays missing unless the CV uses a depth word, or for Excel, shows stronger
 * Excel work such as pivot tables or VLOOKUP. The public schema has only
 * met/missing, so an unmet depth bar is not upgraded.
 */
function recoverExplicitCvMentions(requirements: FitRequirement[], cvText: string, jobText: string): FitRequirement[] {
  if (!cvText.trim()) return requirements;
  return requirements.map((requirement) => {
    if (requirement.status !== "missing") return requirement;
    if (!cvExplicitlyNamesSkill(cvText, requirement.requirement)) return requirement;
    if (requirementAsksDepth(requirement.requirement, jobText) && !cvShowsRequiredDepth(cvText, requirement.requirement, jobText)) {
      return requirement;
    }
    return {
      ...requirement,
      status: "met",
      evidence: honestMentionEvidence(requirement.requirement),
    };
  });
}

/**
 * The model often leaves an explicit nice-to-have off its list, which made a
 * real gap score 100. Add it only when the CV does not already show it.
 */
function omittedPreferred(requirements: FitRequirement[], cvText: string, jobText: string): FitRequirement[] {
  if (!jobText.trim()) return [];
  const requiredKeys = labeledPhrases(jobText, REQUIRED_LABEL).map(requirementKey);
  const phrases = uniquePhrases([...labeledPhrases(jobText, PREFERRED_LABEL), ...clausePhrases(jobText)]);
  const extras: FitRequirement[] = [];
  for (const phrase of phrases) {
    const key = requirementKey(phrase);
    if (!key || !hasConcreteToken(phrase) || requiredKeys.some((required) => keysMatch(key, required))) continue;
    if (alreadyListed(requirements, phrase) || cvShowsPhrase(cvText, phrase)) continue;
    extras.push({ requirement: phrase, status: "missing", importance: "preferred", evidence: "" });
    if (extras.length >= 3) break;
  }
  return extras;
}

const ELIGIBILITY_CLAUSE = /\b(?:(?:fresh|recent|new)\s+graduates?(?:\s+(?:are|is)\s+welcome(?:\s+to\s+apply)?)?|welcome to apply|(?:candidates?|applicants?|applications?)\s+(?:are|is)\s+welcome|(?:are|is)\s+welcome|(?:junior|entry)[- ]level(?:\s+eligibility)?|eligibility)\b/gi;

const ELIGIBILITY_REMAINDER_STOP = new Set([
  ...STOP_WORDS,
  ...RELEVANCE_STOP,
  "junior", "senior", "entry", "level", "role", "position", "candidate", "candidates",
  "applicant", "applicants", "application", "applications", "graduate", "graduates",
  "fresh", "recent", "welcome", "apply", "open", "hiring", "eligibility", "eligible",
]);

/**
 * Eligibility and openness notes are not requirements a CV can show or miss.
 * "Fresh graduates are welcome" and "a junior level" must not move the score.
 * A real skill, degree, or years bar in the same phrase is kept.
 */
function isEligibilityNote(requirement: string): boolean {
  const text = cleanRequirement(requirement);
  if (!text) return false;
  const flagged = new RegExp(ELIGIBILITY_CLAUSE.source, "i").test(text)
    || /^(?:a |an |the )?(?:junior|entry[- ]level|graduate(?:[- ]level)?)$/i.test(requirementKey(text));
  if (!flagged) return false;
  const remainder = text
    .replace(/\([^)]*\)/g, " ")
    .replace(new RegExp(ELIGIBILITY_CLAUSE.source, "gi"), " ")
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const tokens = remainder.split(/\s+/).filter((token) => (
    token.length >= 3 && !ELIGIBILITY_REMAINDER_STOP.has(token) && !/^\d+$/.test(token)
  ));
  return tokens.length === 0;
}

function withoutEligibilityNotes(requirements: FitRequirement[]): FitRequirement[] {
  return requirements.filter((requirement) => !isEligibilityNote(requirement.requirement));
}

function mergeRequirements(requirements: FitRequirement[], extras: FitRequirement[]): FitRequirement[] {
  if (extras.length === 0) return requirements.slice(0, 8);
  const kept = [...requirements];
  while (kept.length + extras.length > 8) {
    let metIndex = -1;
    for (let index = kept.length - 1; index >= 0; index -= 1) {
      if (kept[index]?.status === "met") {
        metIndex = index;
        break;
      }
    }
    if (metIndex < 0) break;
    kept.splice(metIndex, 1);
  }
  return [...kept, ...extras].slice(0, 8);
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
  const requirements = withoutEligibilityNotes(recoverExplicitCvMentions(
    mergeRequirements(model.requirements, omittedPreferred(model.requirements, cvText, jobText)),
    cvText,
    jobText,
  ));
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
        : requiredTeaser(phrase, highlighted.evidence, cvText),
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

List 4 to 6 concrete requirements from the advert (tools, skills, seniority, domain). Copy each requirement as a short phrase from the advert, and keep a leading "a" or "an" when the advert has one. Do not turn that phrase into a bare skill label. Do not list eligibility notes such as who may apply, junior-level openness, or that fresh graduates are welcome. importance is "required" only when the advert marks it must-have, required, or essential. "Nice to have" and "preferred" are "preferred". Always include a requirement the advert explicitly calls nice to have or preferred, even when the CV does not show it. Read the Skills line and every other section of the CV before marking any requirement missing. status is "met" only if the CV clearly shows it, and evidence is a short phrase copied from the CV. If the CV explicitly names that skill or tool, including on a Skills line or in an experience bullet, mark it met. status is "missing" when it is not clearly shown, and evidence is one short sentence saying the CV does not mention it. Do not paste a raw CV line or a skills list.

edit is one useful change, or null. target is an existing sentence copied from the CV. rewrite must do one of these, using only facts already in the CV: (a) speak to the top missing requirement by adding adjacent evidence the CV already states, without claiming that missing skill, tool, or number; or (b) strengthen a requirement the CV already meets by adding scope, a tool, or a result written somewhere else in the CV. Do not append a department, project, or other setting already written on another line. Do not change a number into a word, swap synonyms, or tidy grammar. If the CV has no extra fact you can add, set edit to null.`;
}
