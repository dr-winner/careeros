import { getCountry } from "./jobs-utils";

export type SuggestedAlert = {
  name: string;
  searchQuery: string;
  location: string;
  workMode: "" | "Remote" | "Hybrid" | "On-site";
};

const ROLE_NOUNS = [
  "analyst", "engineer", "developer", "manager", "designer", "officer", "assistant",
  "specialist", "consultant", "coordinator", "accountant", "nurse", "teacher", "intern",
  "director", "administrator", "executive", "architect", "scientist", "writer",
  "recruiter", "auditor", "technician", "associate", "representative", "cashier",
  "driver", "marketer", "advisor", "adviser", "supervisor", "superintendent",
  "lawyer", "attorney", "pharmacist", "midwife",
].join("|");

const ROLE_PHRASE = new RegExp(
  `\\b(?:(?:junior|senior|lead|principal|staff|graduate)\\s+)?(?:[a-z][a-z0-9.+#/-]{1,24}\\s+){0,2}(?:${ROLE_NOUNS})\\b`,
  "i",
);

function firstLine(advert: string): string {
  return advert.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
}

function stripLabel(line: string): string {
  return line.replace(/^(?:job\s*title|role|position|vacancy|opening)\s*[:\-–—]\s*/i, "").trim();
}

function tidyRole(value: string): string {
  const phrase = value
    .replace(/\s+/g, " ")
    .replace(/^(?:a|an|the|our|their)\s+/i, "")
    .replace(/\s+(?:needed|wanted|required|vacancy|role)$/i, "")
    .replace(/[.:;]+$/g, "")
    .trim();
  const words = phrase.split(/\s+/).slice(0, 5);
  const role = words.join(" ");
  if (role.length < 3 || role.length > 80) return "";
  if (!new RegExp(`\\b(?:${ROLE_NOUNS})\\b`, "i").test(role)) return "";
  return role;
}

function roleFromClause(clause: string): string {
  const cleaned = clause.replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.length > 80) return "";
  const words = cleaned.split(/\s+/);
  if (words.length > 6) return "";
  return tidyRole(cleaned);
}

function extractRole(advert: string): { role: string; trailingPlace: string } {
  const line = stripLabel(firstLine(advert));
  const clause = line.split(/\s*[,|]|\s+[–—-]\s+|\s+[:]\s+/)[0] ?? "";
  const fromClause = roleFromClause(clause);
  const role = fromClause || tidyRole(advert.slice(0, 600).match(ROLE_PHRASE)?.[0] ?? "");
  const words = role.split(/\s+/);
  const last = words[words.length - 1] ?? "";
  if (words.length > 1) {
    const place = usableLocation(last);
    const trimmed = place ? tidyRole(words.slice(0, -1).join(" ")) : "";
    if (place && trimmed) return { role: trimmed, trailingPlace: place };
  }
  return { role, trailingPlace: "" };
}

function usableLocation(value: string): string {
  const place = value.split(/[.!?]/)[0]?.replace(/\s+/g, " ").trim() ?? "";
  if (place.length < 2 || place.length > 60) return "";
  const code = getCountry("", place);
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return place.slice(0, 100);
}

function extractLocation(advert: string): string {
  const line = stripLabel(firstLine(advert));
  const parts = line.split(/\s*[,|]\s*|\s+[–—-]\s+/);
  if (parts.length < 2) return "";
  return usableLocation(parts[1] ?? "");
}

function detectWorkMode(advert: string): SuggestedAlert["workMode"] {
  const sample = advert.slice(0, 1500);
  const found = new Set<SuggestedAlert["workMode"]>();
  if (/\bhybrid\b/i.test(sample)) found.add("Hybrid");
  if (/\bon[- ]?site\b/i.test(sample)) found.add("On-site");
  if (/\bremote\b/i.test(sample)) found.add("Remote");
  if (found.size !== 1) return "";
  return [...found][0] ?? "";
}

/** A short title alert. Saved searches match job titles, so the full advert is not the query. */
export function suggestAlertFromAdvert(advert: string): SuggestedAlert | null {
  const extracted = extractRole(advert);
  if (!extracted.role) return null;
  return {
    name: extracted.role.slice(0, 120),
    searchQuery: extracted.role.slice(0, 200),
    location: extractLocation(advert) || extracted.trailingPlace,
    workMode: detectWorkMode(advert),
  };
}
