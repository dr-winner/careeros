import { getCountry, jobApplicationHref } from "./jobs-utils";

export function shouldLoadGhanaEmployerJobs(search: {
  location: string | null;
  workMode: string | null;
}): boolean {
  return getCountry("", search.location) === "GH" && search.workMode?.toLowerCase() !== "remote";
}

// The direct-employer flow uses country=GH even for submissions naming
// another country. Enforce geography again from the approved advert.
export function asGhanaEmployerAlertJob(row: {
  id: string;
  title: string;
  companyName: string | null;
  location: string | null;
  workMode: string | null;
  seniorityLevel: string | null;
  postedAt: Date | null;
  applicationUrl: string | null;
  description?: string | null;
}) {
  const location = row.location?.trim();
  if (!location || getCountry("", location) !== "GH" || !row.postedAt) return null;
  const workMode = row.workMode?.trim().toLowerCase();
  if (workMode !== "on-site" && workMode !== "hybrid") return null;
  const applicationUrl = jobApplicationHref(row.applicationUrl);
  if (!applicationUrl) return null;
  return {
    id: row.id,
    title: row.title,
    companyName: row.companyName || "Unknown Company",
    location,
    workMode: workMode === "hybrid" ? "Hybrid" : "On-site",
    seniorityLevel: row.seniorityLevel || undefined,
    applicationUrl,
    postedAt: row.postedAt,
    source: "Employer",
    description: row.description?.trim() || undefined,
  };
}
