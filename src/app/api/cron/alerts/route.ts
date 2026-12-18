import { NextRequest, NextResponse } from "next/server";
import { Resend } from "resend";
import { isValidCronSecret } from "@/lib/validation";
import { readEnv, getEmailFrom } from "@/lib/env";
import { sendSms, isMoolreSmsConfigured } from "@/lib/moolre";
import { detectSeniority, getCountry, jobApplicationHref, jobMatchesAlertScope } from "@/lib/jobs-utils";
import { asGhanaEmployerAlertJob, shouldLoadGhanaEmployerJobs } from "@/lib/employer-alert-jobs";
import {
  ALERT_LIST_CAP,
  alertNote,
  buildAlertSms,
  plainJobText,
  prepareAlertJobs,
  skillsForSavedCv,
} from "@/lib/alert-fit";

const resendApiKey = readEnv("RESEND_API_KEY");
const resend = resendApiKey ? new Resend(resendApiKey) : null;

const PROVIDER_TIMEOUT_MS = 6_000;

// Adzuna has no GH/NG/KE markets (their API returns 404 for those codes —
// see the same note in /api/jobs). ZA is the only African country Adzuna
// serves, so it's the only one we query. Ghana-focused alerts also use
// approved local employer postings and eligible Remotive roles.
const ADZUNA_COUNTRIES = [
  { name: "South Africa", code: "ZA", region: "Africa" },
];


type SavedSearchRecord = Awaited<ReturnType<typeof import("@/lib/db").prisma.savedSearch.findMany>>[number];
type SavedSearchWithUser = SavedSearchRecord & {
  user: {
    id: string;
    email: string;
    fullName: string | null;
    phone: string | null;
    smsAlerts: boolean;
    headline: string | null;
    experience: string | null;
    desiredRole: string | null;
    resumes: {
      skills: { skillName: string }[];
    }[];
  };
};

interface JobAlert {
  id: string;
  title: string;
  companyName: string;
  location: string;
  workMode: string;
  applicationUrl: string;
  postedAt: Date;
  source: string;
  seniorityLevel?: string;
  description?: string;
  fitScore?: number | null;
  fitVerdict?: string | null;
  missingSkill?: string | null;
}

interface AdzunaJob {
  id: string;
  title: string;
  company: { display_name: string };
  location: { display_name: string };
  redirect_url: string;
  created: string;
  description?: string;
}

interface RemotiveJob {
  id: string;
  title: string;
  company_name: string;
  candidate_required_location: string;
  url: string;
  publication_date: string;
  description?: string;
}

function getBaseUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL || "https://careeros.live").replace(/\/+$/, "");
}

async function fetchJsonWithTimeout(
  input: string,
  init: RequestInit = {},
  timeoutMs = PROVIDER_TIMEOUT_MS,
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(input, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: "application/json",
        ...(init.headers || {}),
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeDate(dateStr: string): Date {
  const date = new Date(dateStr);
  return date;
}

async function fetchFromAdzuna(query: string, country: string): Promise<JobAlert[]> {
  const appId = process.env.ADZUNA_APP_ID;
  const appKey = process.env.ADZUNA_APP_KEY;

  if (!appId || !appKey) return [];

  const countryMap: Record<string, string> = {
    "South Africa": "za",
  };

  const countryCode = countryMap[country];
  if (!countryCode) return [];

  try {
    const url = `https://api.adzuna.com/v1/api/jobs/${countryCode}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}&what=${encodeURIComponent(query)}&results_per_page=20`;
    const data = (await fetchJsonWithTimeout(url)) as { results?: AdzunaJob[] };

    if (!Array.isArray(data.results)) return [];

    return data.results.map((job) => ({
      id: `adzuna-${job.id}`,
      title: job.title,
      companyName: job.company?.display_name || "Unknown",
      location: job.location?.display_name || "Not specified",
      workMode: "Not specified",
      applicationUrl: job.redirect_url || "#",
      postedAt: normalizeDate(job.created || ""),
      source: "Adzuna",
      description: plainJobText(job.description) || undefined,
    }));
  } catch (error) {
    console.error("Adzuna error:", error);
    return [];
  }
}

async function fetchFromRemotive(query: string): Promise<JobAlert[]> {
  try {
    const searchData = (await fetchJsonWithTimeout(
      `https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}&limit=50`,
    )) as { jobs?: RemotiveJob[] };

    if (!Array.isArray(searchData.jobs)) return [];

    return searchData.jobs.map((job) => ({
      id: `remotive-${job.id}`,
      title: job.title,
      companyName: job.company_name || "Unknown",
      location: job.candidate_required_location || "Remote",
      workMode: "Remote",
      applicationUrl: job.url || "#",
      postedAt: normalizeDate(job.publication_date || ""),
      source: "Remotive",
      description: plainJobText(job.description) || undefined,
    }));
  } catch (error) {
    console.error("Remotive error:", error);
    return [];
  }
}

async function fetchJobsForQuery(query: string, location?: string | null): Promise<JobAlert[]> {
  const allJobs: JobAlert[] = [];

  // Fetch only from the matched country (or all countries if no location match)
  const market = getCountry("", location);
  const countriesToSearch = market === "GLOBAL"
    ? ADZUNA_COUNTRIES
    : ADZUNA_COUNTRIES.filter((country) => country.code === market);

  const [adzunaJobs, remotiveJobs] = await Promise.all([
    Promise.all(countriesToSearch.map((c) => fetchFromAdzuna(query, c.name))),
    fetchFromRemotive(query),
  ]);

  for (const jobs of adzunaJobs) {
    allJobs.push(...jobs);
  }
  allJobs.push(...remotiveJobs);

  return allJobs;
}

function tokenizeSearchQuery(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/i)
    .map((token) => token.trim())
    .filter((token) => token.length >= 2)
    .slice(0, 8);
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const ALERT_STOPWORDS = new Set(["and", "or", "the", "of", "in", "for", "at", "to", "a", "an", "jobs", "job"]);

// Match against the TITLE only and require every meaningful token. The old
// rule matched ANY token anywhere (title + company + location), so a saved
// search for "product manager" emailed every "Manager" role and every job
// at a company with "Product" in its name — the fastest way to teach users
// that alerts are spam.
function matchesJobAlert(search: string, job: JobAlert): boolean {
  const tokens = tokenizeSearchQuery(search).filter((t) => !ALERT_STOPWORDS.has(t));
  const title = job.title.toLowerCase();

  if (tokens.length > 0) {
    return tokens.every((token) => title.includes(token));
  }

  return title.includes(search.toLowerCase());
}

function getJobsWithinPeriod(jobs: JobAlert[], hoursBack: number): JobAlert[] {
  const now = Date.now();
  const cutoff = now - hoursBack * 60 * 60 * 1000;
  return jobs.filter((job) => job.postedAt.getTime() >= cutoff && job.postedAt.getTime() <= now);
}

function fitColor(score: number): string {
  if (score >= 80) return "#a78bfa";
  if (score >= 60) return "#22d3ee";
  return "#fbbf24";
}

function renderEmailHtml(
  search: SavedSearchWithUser,
  jobs: JobAlert[],
  baseUrl: string,
  options: { total: number; note: string | null },
): string {
  const jobList = jobs
    .slice(0, ALERT_LIST_CAP)
    .map((job) => {
      const title = escapeHtml(job.title);
      const company = escapeHtml(job.companyName);
      const location = escapeHtml(job.location);
      const workMode = escapeHtml(job.workMode);
      const href = escapeHtml(job.applicationUrl);
      const daysAgo = Math.floor((Date.now() - job.postedAt.getTime()) / (1000 * 60 * 60 * 24));
      const fitLine = job.fitScore == null
        ? ""
        : `<span style="color: ${fitColor(job.fitScore)}; font-size: 13px; font-weight: 600;">${job.fitScore}% fit · ${escapeHtml(job.fitVerdict || "")}</span>${
            job.missingSkill
              ? `<span style="color: #9ca3af; font-size: 13px;"> · Missing: ${escapeHtml(job.missingSkill)}</span>`
              : ""
          }<br>`;

      return `
        <li style="margin-bottom: 12px; padding: 16px; background: #1a1a2e; border-radius: 8px; border: 1px solid rgba(139, 92, 246, 0.2);">
          <strong style="color: #a78bfa; font-size: 16px;">${title}</strong>
          <span style="color: #6b7280; font-size: 14px;"> at ${company}</span><br>
          ${fitLine}
          <span style="color: #9ca3af; font-size: 13px;">${location} • ${workMode} • ${daysAgo === 0 ? "Today" : `${daysAgo}d ago`}</span><br>
          <a href="${href}" target="_blank" style="color: #22d3ee; font-size: 14px; text-decoration: none; display: inline-block; margin-top: 8px;">View Job →</a>
        </li>
      `;
    })
    .join("");

  const alertName = escapeHtml(search.name);
  const searchQuery = escapeHtml(search.searchQuery);
  const locationText = search.location ? ` in ${escapeHtml(search.location)}` : "";
  const manageAlertsUrl = `${baseUrl}/alerts`;
  const greetingName = escapeHtml(search.user.fullName?.trim() || "there");
  const best = jobs.find((job) => job.fitScore != null);
  const heading = best
    ? `${options.total} new job${options.total !== 1 ? "s" : ""} · best fit ${best.fitScore}%`
    : `${options.total} new job${options.total !== 1 ? "s" : ""} found`;
  const note = options.note
    ? `<p style="color: #9ca3af; margin: 12px 0 0; font-size: 13px;">${escapeHtml(options.note)}</p>`
    : "";

  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="margin: 0; padding: 0; background-color: #0a0a0f; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
      <div style="max-width: 600px; margin: 0 auto; padding: 24px;">
        <div style="text-align: center; margin-bottom: 32px;">
          <h1 style="color: #a78bfa; margin: 0; font-size: 28px;">CareerOS</h1>
          <p style="color: #6b7280; margin: 8px 0 0; font-size: 14px;">New jobs matching your alert</p>
        </div>

        <div style="background: linear-gradient(135deg, rgba(139, 92, 246, 0.1), rgba(6, 182, 212, 0.1)); padding: 20px; border-radius: 12px; margin-bottom: 24px; border: 1px solid rgba(139, 92, 246, 0.3);">
          <p style="color: #fafafa; margin: 0; font-size: 16px;">Hi ${greetingName},</p>
          <p style="color: #a78bfa; margin: 12px 0 0; font-size: 14px;">
            <strong>Alert:</strong> ${alertName}<br>
            <span style="color: #9ca3af;">${searchQuery}${locationText}</span>
          </p>
          ${note}
        </div>

        <h2 style="color: #fafafa; margin-bottom: 16px; font-size: 18px;">${heading}</h2>

        <ul style="list-style: none; padding: 0; margin: 0 0 24px 0;">
          ${jobList}
        </ul>

        <div style="text-align: center; margin-top: 24px;">
          <a href="${manageAlertsUrl}" style="display: inline-block; background: linear-gradient(135deg, #8b5cf6, #6d28d9); color: white; padding: 14px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; font-size: 14px;">
            Manage Alerts
          </a>
        </div>

        <p style="color: #4b5563; font-size: 12px; text-align: center; margin-top: 32px;">
          You're receiving this because you set up a job alert on CareerOS.
          <a href="${manageAlertsUrl}" style="color: #8b5cf6; text-decoration: none;">Manage preferences</a>
        </p>
      </div>
    </body>
    </html>
  `;
}

export async function GET(request: NextRequest) {
  try {
    if (!isValidCronSecret(request)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Either channel is enough to run. Previously a missing Resend key
    // returned 503 before any SMS went out, so SMS-only users silently
    // never received alerts and the product looked dead.
    const smsConfigured = isMoolreSmsConfigured();
    if (!resend && !smsConfigured) {
      console.error("Alerts cron: neither RESEND_API_KEY nor Moolre SMS is configured — no alerts can be delivered");
      return NextResponse.json({ error: "No alert delivery channel is configured" }, { status: 503 });
    }
    if (!resend) {
      console.warn("Alerts cron: RESEND_API_KEY missing — sending SMS alerts only");
    }

    const { prisma } = await import("@/lib/db");
    const now = new Date();
    const baseUrl = getBaseUrl();

    const searches = await prisma.savedSearch.findMany({
      where: { alertEnabled: true },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            phone: true,
            smsAlerts: true,
            headline: true,
            experience: true,
            desiredRole: true,
            resumes: {
              where: { isPrimary: true },
              take: 1,
              orderBy: { createdAt: "desc" },
              select: { skills: { select: { skillName: true } } },
            },
          },
        },
      },
      orderBy: [{ createdAt: "asc" }],
    });

    // Read the existing employer feed once, and only if a due alert can use it.
    // No external provider credentials or per-search calls are introduced.
    let ghanaEmployerJobs: Promise<JobAlert[]> | undefined;
    const getGhanaEmployerJobs = () => (ghanaEmployerJobs ??= prisma.job.findMany({
      where: {
        externalSource: "employer",
        status: "active",
        country: "GH",
        postedAt: { gte: new Date(now.getTime() - 7 * 86_400_000), lte: now },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      },
      orderBy: [{ postedAt: "desc" }, { id: "asc" }],
      take: 200,
      select: {
        id: true,
        title: true,
        companyName: true,
        location: true,
        workMode: true,
        seniorityLevel: true,
        postedAt: true,
        applicationUrl: true,
        description: true,
      },
    }).then((rows) => rows.map((row) => {
      const job = asGhanaEmployerAlertJob(row);
      if (!job) return null;
      return { ...job, description: plainJobText(row.description) || undefined };
    }).filter((row): row is NonNullable<typeof row> => row !== null))
      .catch((error) => {
        console.error("Alerts cron failed to read local employer postings:", error);
        return [];
      }));

    let emailsSent = 0;
    let smsSent = 0;
    let searchesChecked = 0;
    let searchesMatched = 0;

    for (const search of searches as SavedSearchWithUser[]) {
      searchesChecked++;

      if (!search.user?.email) continue;

      const frequencyHours = search.alertFrequency === "weekly" ? 168 : 24;

      if (search.lastNotified) {
        const hoursSince = (now.getTime() - search.lastNotified.getTime()) / (1000 * 60 * 60);
        if (hoursSince < frequencyHours) continue;
      }

      try {
        const [providerJobs, localJobs] = await Promise.all([
          fetchJobsForQuery(search.searchQuery, search.location),
          shouldLoadGhanaEmployerJobs(search) ? getGhanaEmployerJobs() : Promise.resolve([]),
        ]);
        const recentJobs = getJobsWithinPeriod([...providerJobs, ...localJobs], frequencyHours);

        if (recentJobs.length === 0) continue;

        const matchKeys = new Set<string>();
        const matchedJobs = recentJobs
          .filter((job) => matchesJobAlert(search.searchQuery, job) && jobApplicationHref(job.applicationUrl) &&
            jobMatchesAlertScope({
              ...job,
              country: getCountry(job.source.toLowerCase(), job.location),
              postedAt: job.postedAt.toISOString(),
              seniorityLevel: job.seniorityLevel || detectSeniority(job.title),
            }, search))
          .sort((a, b) => b.postedAt.getTime() - a.postedAt.getTime())
          .filter((job) => {
            const key = `${job.title.trim().toLowerCase()}::${job.companyName.trim().toLowerCase()}`;
            if (matchKeys.has(key)) return false;
            matchKeys.add(key);
            return true;
          });

        if (matchedJobs.length === 0) continue;

        searchesMatched++;

        // Dictionary overlap only. No model call, and no CV text is loaded.
        const cv = skillsForSavedCv(search.user);
        const prepared = prepareAlertJobs(matchedJobs, cv.skills);
        const note = alertNote({ hasCv: cv.hasCv, skills: cv.skills, ranked: prepared.ranked });
        const bestFit = prepared.jobs.find((job) => job.fitScore != null);
        const subject = bestFit
          ? `New jobs matching "${search.searchQuery}" (${prepared.total}) · best fit ${bestFit.fitScore}%`
          : `New jobs matching "${search.searchQuery}" (${prepared.total})`;
        const topJob = prepared.jobs[0];
        if (!topJob) continue;

        const wantsSms = search.user.smsAlerts && !!search.user.phone && smsConfigured;
        let delivered = false;

        if (resend) {
          try {
            const email = await resend.emails.send({
              from: getEmailFrom(),
              to: search.user.email,
              subject,
              html: renderEmailHtml(search, prepared.jobs, baseUrl, { total: prepared.total, note }),
            });
            if (email.error) throw new Error(`Alert delivery rejected: ${email.error.name}`);
            emailsSent++;
            delivered = true;
          } catch (emailError) {
            console.error(`Email alert failed for search ${search.id}:`, emailError);
            if (!wantsSms) throw emailError;
          }
        }

        // SMS stays short. A fit line is added only when it still fits in
        // one segment; otherwise the previous wording is sent.
        if (wantsSms) {
          const smsBody = buildAlertSms({
            count: prepared.total,
            query: search.searchQuery,
            title: topJob.title,
            company: topJob.companyName,
            fitScore: topJob.fitScore ?? null,
            missingSkill: topJob.missingSkill ?? null,
            alertsUrl: `${baseUrl}/alerts`,
          });

          try {
            const sms = await sendSms([
              { recipient: search.user.phone!, message: smsBody, ref: `alert-${search.id}-${now.getTime()}` },
            ]);
            if (sms.ok) {
              smsSent++;
              delivered = true;
            } else {
              console.error(`SMS alert failed for search ${search.id}: ${sms.code}`);
            }
          } catch (smsError) {
            console.error(`SMS alert error for search ${search.id}:`, smsError);
          }
        }

        // Only mark notified when something actually reached the user, so
        // a transient provider failure retries on the next run instead of
        // silently skipping a whole day/week.
        if (delivered) {
          await prisma.savedSearch.update({
            where: { id: search.id },
            data: { lastNotified: now },
          });
        }
      } catch (error) {
        console.error(`Error processing search ${search.id}:`, error);
      }
    }

    return NextResponse.json({
      success: true,
      searchesChecked,
      searchesMatched,
      emailsSent,
      smsSent,
      timestamp: now.toISOString(),
    });
  } catch (error) {
    console.error("Cron job error:", error);
    return NextResponse.json({ error: "Failed to send alerts" }, { status: 500 });
  }
}
