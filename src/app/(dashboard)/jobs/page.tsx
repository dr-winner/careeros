"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useAuth, useUser } from "@clerk/nextjs";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { quickMatchScore, roleRelevanceBoost, countryNameToCode, JOBS_LIST_STORAGE_KEY, coerceFeedJob, emptyBrowseRoleHint, emptyBrowseNoOverlapCopy, asPlainText, decodeHtmlEntities } from "@/lib/jobs-utils";
import { sanitizeSkillList } from "@/lib/skills";

// Modal for analyzing a job found anywhere — WhatsApp, a company page,
// an agency list. The user brings the advert; CareerOS scores it.
function PasteJobPanel({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [company, setCompany] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/jobs/paste", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, companyName: company, description }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not save this job.");
        return;
      }
      toast.success("Job saved — analyzing your fit…");
      router.push(`/jobs/${encodeURIComponent(data.jobId)}`);
    } catch {
      setError("Something went wrong. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl border border-white/[0.08] bg-[#0d0d18] p-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-1">
          <h2 className="text-lg font-bold text-white">Analyze a job from anywhere</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/5">
            <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <p className="text-xs text-zinc-500 mb-5">
          Found a vacancy on WhatsApp, a company site, or an agency list? Paste it here
          and get your fit score, gaps, and cover letter for it.
        </p>
        <div className="space-y-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Job title, e.g. Accounts Officer *"
            className="agent-input w-full"
          />
          <input
            type="text"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            placeholder="Company (optional)"
            className="agent-input w-full"
          />
          <textarea
            value={description}
            onChange={(e) => { setDescription(e.target.value); if (error) setError(""); }}
            placeholder="Paste the full job advert here — requirements, responsibilities, everything…"
            className="w-full h-40 bg-black/40 border border-white/[0.06] rounded-xl p-3 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-purple-500/40 transition-colors resize-none"
          />
          {error && <p className="text-xs text-amber-400">{error}</p>}
          <button
            onClick={submit}
            disabled={submitting || title.trim().length < 3 || description.trim().length < 100}
            className="w-full agent-button-primary justify-center py-3 text-sm font-bold press-scale disabled:opacity-50"
          >
            {submitting ? (
              <>
                <div className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                Saving…
              </>
            ) : (
              "Save & Analyze My Fit →"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

function stripHtml(html: unknown): string {
  return decodeHtmlEntities(asPlainText(html))
    .replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

interface Job {
  id: string;
  title: string;
  companyName: string;
  location: string;
  country: string;
  workMode: string;
  seniorityLevel: string;
  employmentType: string;
  description: string;
  requirements: string;
  postedAt: string;
  isSaved: boolean;
  applicationUrl: string;
}

const COUNTRY_OPTIONS = [
  { value: "",       label: "All Countries" },
  { value: "GH",    label: "Ghana + worldwide remote" },
  { value: "NG",    label: "Nigeria + worldwide remote" },
  { value: "KE",    label: "Kenya + worldwide remote" },
  { value: "ZA",    label: "South Africa + worldwide remote" },
  { value: "REMOTE",label: "Remote / Global" },
  { value: "GB",    label: "United Kingdom" },
  { value: "US",    label: "United States" },
  { value: "CA",    label: "Canada" },
  { value: "AU",    label: "Australia" },
  { value: "IN",    label: "India" },
];

const WORK_MODE_OPTIONS = [
  { value: "",           label: "Any Mode" },
  { value: "Remote",     label: "Remote" },
  { value: "Hybrid",     label: "Hybrid" },
  { value: "Contract",   label: "Contract" },
  { value: "On-site",    label: "On-site" },
];

const SENIORITY_OPTIONS = [
  { value: "",            label: "Any Level" },
  { value: "Entry-Level", label: "Entry-Level" },
  { value: "Mid-Level",   label: "Mid-Level" },
  { value: "Senior",      label: "Senior" },
];

const EMPLOYMENT_OPTIONS = [
  { value: "",           label: "Any Type" },
  { value: "full-time",  label: "Full-time" },
  { value: "part-time",  label: "Part-time" },
  { value: "contract",   label: "Contract" },
  { value: "internship", label: "Internship" },
];

const DATE_OPTIONS = [
  { value: "",      label: "Any time" },
  { value: "today", label: "Today" },
  { value: "week",  label: "Past week" },
  { value: "month", label: "Past month" },
];

function FilterSelect({
  value,
  onChange,
  options,
  active,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  active: boolean;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`h-8 pl-3 pr-7 rounded-lg text-xs border appearance-none cursor-pointer focus:outline-none transition-all ${
        active
          ? "bg-purple-500/20 border-purple-500/40 text-purple-300"
          : "bg-white/[0.04] border-white/[0.06] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
      }`}
      style={{ backgroundImage: "none" }}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-[#0d0d18] text-zinc-200">
          {o.label}
        </option>
      ))}
    </select>
  );
}

function getWorkModeAccentBar(workMode: string): string {
  switch (workMode) {
    case "Remote": return "accent-bar-cyan";
    case "Contract": return "accent-bar-amber";
    case "Hybrid": return "accent-bar-green";
    case "Full-time": return "accent-bar-purple";
    case "On-site": return "accent-bar-zinc";
    default: return "accent-bar-zinc";
  }
}

interface OnboardingJobPreferences {
  remoteOnly?: boolean;
}

export default function JobsPage() {
  const { userId, isLoaded } = useAuth();
  const { user: clerkUser } = useUser();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [showPaste, setShowPaste] = useState(false);
  // The OS layer: user's extracted skills, matched against every listed
  // job automatically — jobs arrive pre-ranked, no analyze click needed.
  const [userSkills, setUserSkills] = useState<string[]>([]);
  const [sortByMatch, setSortByMatch] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [search, setSearch] = useState("");
  const [targetRole, setTargetRole] = useState("");
  const [location, setLocation] = useState("");
  const [workMode, setWorkMode] = useState("");
  const [seniority, setSeniority] = useState("");
  const [country, setCountry] = useState("");
  const [employmentType, setEmploymentType] = useState("");
  const [datePosted, setDatePosted] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [totalJobs, setTotalJobs] = useState(0);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const savingRefs = useRef<Record<string, boolean>>({});

  const LIST_CACHE_KEY = "careeros-jobs-list-v1";
  const LIST_CACHE_TTL = 5 * 60 * 1000; // 5 min — matches server-side TTL

  const persistJobs = useCallback((jobList: Job[]) => {
    if (typeof window === "undefined" || jobList.length === 0) return;
    try {
      // Per-job cache for detail navigation
      const existing = sessionStorage.getItem("dashboard-job-cache");
      const cache = existing ? JSON.parse(existing) : {};
      for (const job of jobList) {
        const coerced = coerceFeedJob(job as unknown as Record<string, unknown>);
        if (coerced) cache[String(coerced.id)] = coerced;
      }
      sessionStorage.setItem("dashboard-job-cache", JSON.stringify(cache));
    } catch {
      // ignore
    }
  }, []);

  const saveListCache = useCallback((jobList: Job[], total: number) => {
    if (typeof window === "undefined" || jobList.length === 0) return;
    try {
      sessionStorage.setItem(LIST_CACHE_KEY, JSON.stringify({ jobs: jobList, total, ts: Date.now() }));
    } catch { /* ignore */ }
  }, [LIST_CACHE_KEY]);

  const loadListCache = useCallback((): { jobs: Job[]; total: number } | null => {
    if (typeof window === "undefined") return null;
    try {
      const raw = sessionStorage.getItem(LIST_CACHE_KEY);
      if (!raw) return null;
      const { jobs: j, total, ts } = JSON.parse(raw);
      if (Date.now() - ts > LIST_CACHE_TTL) return null;
      const jobs = (j as Job[])
        .map((job) => coerceFeedJob(job as unknown as Record<string, unknown>) as Job | null)
        .filter((job): job is Job => job != null);
      return { jobs, total };
    } catch { return null; }
  }, [LIST_CACHE_KEY, LIST_CACHE_TTL]);

  const fetchJobs = useCallback(
    async (isNewSearch = true, overrides?: Partial<{
      search: string; location: string; workMode: string; seniority: string;
      country: string; employmentType: string; datePosted: string; cursor: string | null;
    }>) => {
      const s = overrides?.search ?? search;
      const l = overrides?.location ?? location;
      const wm = overrides?.workMode ?? workMode;
      const sr = overrides?.seniority ?? seniority;
      const ct = overrides?.country ?? country;
      const et = overrides?.employmentType ?? employmentType;
      const dp = overrides?.datePosted ?? datePosted;
      const cur = isNewSearch ? null : (overrides?.cursor ?? cursor);

      // Stale-while-revalidate: serve cached list immediately on initial default load
      if (isNewSearch && !s && !l && !wm && !sr && !ct && !et && !dp) {
        const cached = loadListCache();
        if (cached) {
          setJobs(cached.jobs);
          setTotalJobs(cached.total);
          setLoading(false); // show stale immediately, fetch quietly in background
        } else {
          setLoading(true);
        }
      } else if (isNewSearch) {
        setLoading(true);
      } else {
        setLoadingMore(true);
      }

      try {
        const params = new URLSearchParams();
        params.set("useCursor", "true");
        params.set("pageSize", "20");
        if (s)   params.set("search", s);
        if (l)   params.set("location", l);
        if (wm)  params.set("workMode", wm);
        if (sr)  params.set("seniority", sr);
        if (ct)  params.set("country", ct);
        if (et)  params.set("employmentType", et);
        if (dp)  params.set("datePosted", dp);
        if (cur) params.set("cursor", cur);

        const response = await fetch(`/api/jobs?${params}`);
        const data = await response.json();
        const nextJobs: Job[] = ((data.jobs || []) as Job[])
          .map((job) => coerceFeedJob(job as unknown as Record<string, unknown>) as Job | null)
          .filter((job): job is Job => job != null);

        if (isNewSearch) {
          setJobs(nextJobs);
          persistJobs(nextJobs);
          if (!s && !l && !wm && !sr && !ct && !et && !dp) {
            saveListCache(nextJobs, data.pagination?.total || nextJobs.length);
          }
        } else {
          setJobs((prev) => {
            const merged = [...prev, ...nextJobs];
            persistJobs(merged);
            return merged;
          });
        }

        setCursor(data.pagination?.cursor || null);
        setHasMore(data.pagination?.hasMore || false);
        setTotalJobs(data.pagination?.total || nextJobs.length);
      } catch (error) {
        console.error("Error fetching jobs:", error);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [search, location, workMode, seniority, country, employmentType, datePosted, cursor, persistJobs, loadListCache, saveListCache],
  );

  const syncJobsUrl = (
    nextSearch: string,
    nextCountry: string,
    filters: { location?: string; workMode?: string; seniority?: string; employmentType?: string; datePosted?: string } = {},
  ) => {
    const params = new URLSearchParams();
    if (nextSearch.trim()) params.set("search", nextSearch.trim());
    if (nextCountry) params.set("country", nextCountry);
    for (const [key, value] of Object.entries({ location, workMode, seniority, employmentType, datePosted, ...filters })) {
      if (value) params.set(key, value);
    }
    const qs = params.toString();
    const href = qs ? `/jobs?${qs}` : "/jobs";
    window.history.replaceState(null, "", href);
    try {
      sessionStorage.setItem(JOBS_LIST_STORAGE_KEY, href);
    } catch {
      // private mode
    }
  };

  useEffect(() => {
    if (!userId || !clerkUser) return;
    const url = new URLSearchParams(window.location.search);
    const urlSearch = (url.get("search") || "").trim();
    const urlCountry = url.get("country") || "";
    const location = url.get("location") || "";
    const seniority = url.get("seniority") || "";
    const employmentType = url.get("employmentType") || "";
    const datePosted = url.get("datePosted") || "";
    const filters = { location, seniority, employmentType, datePosted };
    setSearch(urlSearch);
    setLocation(location);
    setSeniority(seniority);
    setEmploymentType(employmentType);
    setDatePosted(datePosted);

    const prefs = (clerkUser.publicMetadata?.onboardingJobPreferences ?? null) as
      | OnboardingJobPreferences
      | null;
    const wm = url.get("workMode") || (prefs?.remoteOnly ? "Remote" : "");
    setWorkMode(wm);

    fetch("/api/user/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const role = (data?.user?.desiredRole || data?.user?.roleType || "").trim();
        if (role) setTargetRole(role);
        const profileCountry = countryNameToCode(data?.user?.country);
        const ct = urlCountry || profileCountry;
        if (ct) setCountry(ct);
        fetchJobs(true, {
          search: urlSearch,
          ...(ct ? { country: ct } : {}),
          ...filters,
          workMode: wm,
        });
        syncJobsUrl(urlSearch, ct, { ...filters, workMode: wm });
      })
      .catch(() => {
        fetchJobs(true, {
          search: urlSearch,
          ...(urlCountry ? { country: urlCountry } : {}),
          ...filters,
          workMode: wm,
        });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, clerkUser?.id]);

  // Load the user's extracted skills once so every listed job can be
  // quick-matched automatically.
  useEffect(() => {
    if (!userId) return;
    fetch("/api/user/resumes")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const resumes = data?.resumes || [];
        const primary = resumes.find((r: { isPrimary: boolean }) => r.isPrimary) || resumes[0];
        const skills = sanitizeSkillList(
          (primary?.skills || []).map((s: { skillName: string }) => s.skillName),
        );
        setUserSkills(skills);
      })
      .catch(() => {});
  }, [userId]);

  const matchFor = useCallback(
    (job: Job): number | null => {
      const text = `${job.title} ${job.description || ""} ${job.requirements || ""}`;
      // Some sources return no description in list mode — a 0% badge
      // computed from a bare title would be misleading, so show nothing.
      if (text.trim().length < 60) return null;
      return quickMatchScore(userSkills, text).score;
    },
    [userSkills],
  );

  const emptyBrowse = !search.trim();
  // Empty browse keeps server rank. Client skill-sort only runs after a search
  // so page 1 does not fight the API order.
  const displayedJobs =
    !emptyBrowse && sortByMatch && (userSkills.length > 0 || !!targetRole)
      ? [...jobs].sort((a, b) => {
          const roleB = roleRelevanceBoost(b, targetRole);
          const roleA = roleRelevanceBoost(a, targetRole);
          if (roleB !== roleA) return roleB - roleA;
          return (matchFor(b) ?? 0) - (matchFor(a) ?? 0);
        })
      : jobs;

  const roleBoostedOnPage =
    !!targetRole && jobs.some((j) => roleRelevanceBoost(j, targetRole) > 0);
  const emptyBrowseHint = emptyBrowseRoleHint({
    targetRole,
    search,
    country,
    hasRoleMatch: roleBoostedOnPage,
  });
  const noOverlapCopy = emptyBrowseHint.showNoOverlapCta
    ? emptyBrowseNoOverlapCopy(targetRole)
    : null;

  const handleSearch = () => {
    const q = search.trim();
    setSearch(q);
    setCursor(null);
    syncJobsUrl(q, country);
    fetchJobs(true, { search: q });
  };

  const focusOnTargetRole = () => {
    const q = targetRole.trim();
    if (!q) return;
    setSearch(q);
    setCursor(null);
    syncJobsUrl(q, country);
    fetchJobs(true, { search: q });
    searchInputRef.current?.focus();
  };

  const clearSearch = () => {
    setSearch("");
    setCursor(null);
    syncJobsUrl("", country);
    fetchJobs(true, { search: "" });
  };

  const handleFilterChange = <K extends string>(
    setter: (v: K) => void,
    value: K,
    field: "country" | "workMode" | "seniority" | "employmentType" | "datePosted",
  ) => {
    setter(value);
    setCursor(null);
    if (field === "country") syncJobsUrl(search, value);
    else syncJobsUrl(search, country, { [field]: value });
    fetchJobs(true, { [field]: value });
  };

  const clearAllFilters = () => {
    setSearch("");
    setLocation("");
    setWorkMode("");
    setSeniority("");
    setCountry("");
    setEmploymentType("");
    setDatePosted("");
    setCursor(null);
    syncJobsUrl("", "", { location: "", workMode: "", seniority: "", employmentType: "", datePosted: "" });
    fetchJobs(true, {
      search: "", location: "", workMode: "", seniority: "",
      country: "", employmentType: "", datePosted: "", cursor: null,
    });
  };

  const toggleSave = async (jobId: string) => {
    if (!userId) return;
    if (savingRefs.current[jobId]) return;
    savingRefs.current[jobId] = true;
    try {
      const job = jobs.find((j) => j.id === jobId);
      const response = await fetch("/api/jobs/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          job
            ? {
                jobId: job.id,
                title: job.title,
                companyName: job.companyName,
                location: job.location,
                country: job.country,
                workMode: job.workMode,
                description: job.description || null,
                applicationUrl: job.applicationUrl,
              }
            : { jobId },
        ),
      });
      if (response.ok) {
        setJobs((prev) =>
          prev.map((j) => (j.id === jobId ? { ...j, isSaved: !j.isSaved } : j)),
        );
      } else {
        toast.error("Failed to save job. Please try again.");
      }
    } catch {
      toast.error("Failed to save job. Please try again.");
    } finally {
      savingRefs.current[jobId] = false;
    }
  };

  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diff = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24));
    if (!Number.isFinite(diff) || diff < 0) return "Date not listed";
    if (diff === 0) return "Today";
    if (diff === 1) return "1d";
    if (diff < 7) return `${diff}d`;
    if (diff < 30) return `${Math.floor(diff / 7)}w`;
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  };

  const activeFilterCount = [search, workMode, seniority, country, employmentType, datePosted, location].filter(Boolean).length;

  if (!isLoaded) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="h-5 w-5 rounded-full border-2 border-purple-500/30 border-t-purple-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      {/* Header */}
      <div className="mb-5 animate-fade-up flex items-end justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold gradient-text">Find Jobs</h1>
          <p className="text-sm text-zinc-400 mt-0.5">
            {loading ? "Searching..." : (
              <>
                <span className="text-white font-medium">{totalJobs.toLocaleString()}</span>
                {country === "GH"
                  ? " live opportunities in Ghana and worldwide remote"
                  : country === "NG"
                    ? " live opportunities in Nigeria and worldwide remote"
                    : country === "KE"
                      ? " live opportunities in Kenya and worldwide remote"
                      : country === "ZA"
                        ? " live opportunities in South Africa and worldwide remote"
                        : country === "REMOTE"
                          ? " remote roles worldwide"
                          : " live opportunities across Africa & globally"}
              </>
            )}
          </p>
        </div>
        <button
          onClick={() => setShowPaste(true)}
          className="flex items-center gap-2 rounded-xl border border-cyan-500/30 bg-cyan-500/[0.06] px-4 py-2.5 text-sm font-medium text-cyan-300 hover:bg-cyan-500/10 transition-all press-scale"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
          </svg>
          Paste a job from anywhere
        </button>
      </div>

      {showPaste && <PasteJobPanel onClose={() => setShowPaste(false)} />}

      {/* Search bar */}
      <div className="animate-fade-up delay-100 agent-card p-2 mb-3">
        <div className="flex gap-2">
          <div className="flex-1 relative">
            <svg className="absolute left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <input
              ref={searchInputRef}
              type="text"
              placeholder={
                targetRole
                  ? `Search “${targetRole}”, or leave empty to browse`
                  : "Job title, skill, or company..."
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="w-full bg-transparent pl-11 pr-10 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-500 hover:text-white"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
          <button
            onClick={handleSearch}
            className="agent-button-primary press-scale"
          >
            Search
          </button>
        </div>
        {emptyBrowseHint.line && (
          <p className={`px-4 pb-2 mono ${emptyBrowseHint.showNoOverlapCta ? "text-xs text-zinc-400" : "text-[10px] text-zinc-600"}`}>
            {emptyBrowseHint.line}
          </p>
        )}
      </div>

      {/* Filter bar */}
      <div className="animate-fade-up delay-200 mb-5 flex flex-wrap items-center gap-2">
        <FilterSelect
          value={country}
          onChange={(v) => handleFilterChange(setCountry, v, "country")}
          options={COUNTRY_OPTIONS}
          active={!!country}
        />
        <FilterSelect
          value={workMode}
          onChange={(v) => handleFilterChange(setWorkMode, v, "workMode")}
          options={WORK_MODE_OPTIONS}
          active={!!workMode}
        />
        <FilterSelect
          value={seniority}
          onChange={(v) => handleFilterChange(setSeniority, v, "seniority")}
          options={SENIORITY_OPTIONS}
          active={!!seniority}
        />
        <FilterSelect
          value={employmentType}
          onChange={(v) => handleFilterChange(setEmploymentType, v, "employmentType")}
          options={EMPLOYMENT_OPTIONS}
          active={!!employmentType}
        />
        <FilterSelect
          value={datePosted}
          onChange={(v) => handleFilterChange(setDatePosted, v, "datePosted")}
          options={DATE_OPTIONS}
          active={!!datePosted}
        />

        {/* Location text input */}
        <div className="relative">
          <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
          </svg>
          <input
            type="text"
            placeholder="City or region..."
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSearch()}
            className={`h-8 pl-8 pr-3 rounded-lg text-xs border focus:outline-none transition-all w-36 ${
              location
                ? "bg-purple-500/20 border-purple-500/40 text-purple-300 placeholder:text-purple-400/50"
                : "bg-white/[0.04] border-white/[0.06] text-zinc-400 placeholder:text-zinc-600 hover:border-white/20"
            }`}
          />
        </div>

        {/* Clear */}
        {activeFilterCount > 0 && (
          <button
            onClick={clearAllFilters}
            className="h-8 px-3 rounded-lg text-xs text-zinc-500 hover:text-white border border-white/[0.08] hover:border-white/20 transition-all flex items-center gap-1.5"
          >
            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
            Clear ({activeFilterCount})
          </button>
        )}
      </div>

      {/* Results */}
      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="agent-card p-5 animate-pulse">
              <div className="flex justify-between mb-3">
                <div className="space-y-2">
                  <div className="h-4 w-52 rounded bg-white/5" />
                  <div className="h-3 w-32 rounded bg-white/5" />
                </div>
                <div className="h-4 w-12 rounded bg-white/5" />
              </div>
              <div className="flex gap-2 mb-3">
                <div className="h-3 w-28 rounded bg-white/5" />
                <div className="h-5 w-16 rounded bg-white/5" />
              </div>
              <div className="h-3 w-full rounded bg-white/5 mb-1.5" />
              <div className="h-3 w-3/4 rounded bg-white/5" />
            </div>
          ))}
        </div>
      ) : jobs.length === 0 ? (
        <div className="agent-card p-12 text-center">
          <div className="empty-state-icon">
            <svg className="h-7 w-7 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
          </div>
          <p className="text-zinc-400 mb-1">No jobs match these filters</p>
          <p className="text-xs text-zinc-600 mb-4 max-w-sm mx-auto">
            {search && country === "GH"
              ? `Local Ghana boards rarely list “${search}” as a title. Clear the search to browse Ghana roles and worldwide remote.`
              : search
                ? `No titles matched “${search}”. Clear the search to browse, or try a broader term like “security” or “engineer”.`
                : noOverlapCopy
                  ? noOverlapCopy.body
                  : "Try All Countries, or paste a job you found on WhatsApp / a company site."}
          </p>
          {activeFilterCount > 0 && (
            <button onClick={clearAllFilters} className="text-sm text-purple-400 hover:text-purple-300 transition-colors">
              Clear all filters
            </button>
          )}
          {noOverlapCopy && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={focusOnTargetRole} className="agent-button-primary text-xs">
                Search “{targetRole}”
              </button>
              <button type="button" onClick={() => setShowPaste(true)} className="agent-button text-xs">
                Paste a job
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-4">
            <p className="text-xs text-zinc-500">
              <span className="text-white font-medium">{totalJobs.toLocaleString()}</span> result{totalJobs !== 1 ? "s" : ""}
              {activeFilterCount > 0 && <span className="text-purple-400"> · {activeFilterCount} filter{activeFilterCount !== 1 ? "s" : ""} active</span>}
            </p>
            <div className="flex items-center gap-2">
              <div className="h-1.5 w-1.5 rounded-full bg-green-400 animate-pulse" />
              <span className="text-xs text-zinc-500">Live</span>
            </div>
          </div>

          {noOverlapCopy && (
            <div className="agent-card p-4 mb-3 border-cyan-500/20">
              <p className="text-sm font-medium text-white">{noOverlapCopy.title}</p>
              <p className="mono text-xs text-zinc-500 mt-1 leading-relaxed">{noOverlapCopy.body}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={focusOnTargetRole} className="agent-button-primary text-xs">
                  Search “{targetRole}”
                </button>
                <button type="button" onClick={() => setShowPaste(true)} className="agent-button text-xs">
                  Paste a job
                </button>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {(userSkills.length > 0 || targetRole) && (
              <div className="flex items-center justify-between gap-3 px-1">
                <p className="mono text-[10px] text-zinc-600">
                  {emptyBrowse
                    ? `Feed order from the server${targetRole ? ` · ${emptyBrowseHint.line || `target ${targetRole}`}` : ""}`
                    : userSkills.length > 0
                      ? `Quick match: your ${userSkills.length} extracted skills vs each advert · full AI analysis on the job page`
                      : roleBoostedOnPage
                        ? `Ranked by your target role (${targetRole})`
                        : `Target role: ${targetRole} · search to focus the feed`}
                </p>
                {!emptyBrowse && (
                  <button
                    onClick={() => setSortByMatch((v) => !v)}
                    className={`mono text-[10px] px-2.5 py-1 rounded-md border transition-all flex-shrink-0 ${
                      sortByMatch
                        ? "border-purple-500/40 bg-purple-500/10 text-purple-300"
                        : "border-white/[0.08] text-zinc-500 hover:text-zinc-300"
                    }`}
                  >
                    {sortByMatch ? "Sorted: best match" : "Sort by match"}
                  </button>
                )}
              </div>
            )}
            {displayedJobs.map((job) => (
              <div
                key={job.id}
                className={`rounded-2xl border border-white/[0.08] bg-[#0d0d18] overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:border-purple-500/30 hover:shadow-lg hover:shadow-purple-500/5 ${getWorkModeAccentBar(job.workMode)}`}
              >
                <div className="p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start gap-2 flex-wrap">
                        {userSkills.length > 0 && (() => {
                          const m = matchFor(job);
                          if (m === null) return null;
                          return (
                            <span
                              title="Quick match — your skills found in this advert. Open the job for the full AI analysis."
                              className={`mono text-[10px] font-bold px-1.5 py-0.5 rounded border flex-shrink-0 mt-0.5 ${
                                m >= 60
                                  ? "bg-green-500/10 text-green-400 border-green-500/25"
                                  : m >= 30
                                    ? "bg-amber-500/10 text-amber-400 border-amber-500/25"
                                    : "bg-white/[0.04] text-zinc-500 border-white/[0.08]"
                              }`}
                            >
                              {m}%
                            </span>
                          );
                        })()}
                        <h3 className="text-sm font-bold text-white">{asPlainText(job.title, "Untitled role")}</h3>
                        {userId && (
                          <button
                            onClick={() => toggleSave(job.id)}
                            title={job.isSaved ? "Unsave" : "Save job"}
                            className={`p-1 rounded-md transition-all flex-shrink-0 mt-0.5 ${
                              job.isSaved ? "text-amber-400" : "text-zinc-600 hover:text-amber-400"
                            }`}
                          >
                            <svg className="h-3.5 w-3.5" fill={job.isSaved ? "currentColor" : "none"} viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
                            </svg>
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-cyan-400 mt-0.5 font-medium">{asPlainText(job.companyName, "Unknown Company")}</p>

                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        {job.location && (
                          <span className="inline-flex items-center gap-1 text-xs text-zinc-500">
                            <svg className="h-3 w-3 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                            </svg>
                            {job.location}
                          </span>
                        )}
                        <span className={`text-[11px] font-medium px-2 py-0.5 rounded-md border ${
                          job.workMode === "Remote"
                            ? "bg-cyan-500/10 text-cyan-400 border-cyan-500/20"
                            : job.workMode === "Hybrid"
                              ? "bg-green-500/10 text-green-400 border-green-500/20"
                              : job.workMode === "Contract"
                                ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                                : "bg-purple-500/10 text-purple-400 border-purple-500/20"
                        }`}>
                          {job.workMode}
                        </span>
                        {job.seniorityLevel && (
                          <span className="text-[11px] text-zinc-600">{job.seniorityLevel}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex-shrink-0 text-right">
                      <span className="text-[11px] text-zinc-600">{formatDate(job.postedAt)}</span>
                    </div>
                  </div>

                  {job.description && (
                    <p className="mt-3 text-xs text-zinc-500 line-clamp-2 leading-relaxed">
                      {stripHtml(job.description)}
                    </p>
                  )}

                  <div className="mt-4 flex gap-2">
                    <Link
                      href={`/jobs/${job.id}`}
                      onClick={() => persistJobs([job])}
                      className="flex-1 text-center py-2 rounded-lg border border-purple-500/25 text-purple-400 hover:bg-purple-500/10 transition-all text-xs font-medium"
                    >
                      View Details
                    </Link>
                    <a
                      href={
                        job.applicationUrl?.startsWith("http://") || job.applicationUrl?.startsWith("https://") || job.applicationUrl?.startsWith("mailto:")
                          ? job.applicationUrl
                          : `https://${job.applicationUrl}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 text-center py-2 rounded-lg agent-button-primary text-xs font-medium"
                    >
                      Apply
                    </a>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {hasMore && (
            <div className="mt-6 flex justify-center">
              <button
                onClick={() => fetchJobs(false)}
                disabled={loadingMore}
                className="w-full py-3 rounded-xl border border-white/[0.08] text-sm text-zinc-400 hover:bg-white/5 hover:border-white/20 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {loadingMore ? (
                  <>
                    <div className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                    Loading more jobs...
                  </>
                ) : (
                  <>
                    Load more results
                    <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </>
                )}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
