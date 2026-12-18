"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { toast } from "sonner";
import ApplicationPackPanel from "@/components/application-pack-panel";
import CvFitComparison from "@/components/cv-fit-comparison";
import PaywallModal from "@/components/paywall-modal";
import { useAnalytics } from "@/lib/analytics";
import { JOBS_LIST_STORAGE_KEY, coerceFeedJob, asPlainText, asFiniteNumber, decodeHtmlEntities, jobAlertHref, jobApplicationHref } from "@/lib/jobs-utils";

function stripHtml(html: unknown): string {
  return decodeHtmlEntities(asPlainText(html)).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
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
  salaryMin?: number;
  salaryMax?: number;
  isSaved: boolean;
  applicationUrl: string;
  source?: string;
}

export default function JobDetailPage() {
  const params = useParams<{ id: string | string[] }>();
  const { userId } = useAuth();
  const analytics = useAnalytics();
  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);
  const [hasApplied, setHasApplied] = useState(false);
  const [fitScore, setFitScore] = useState<number | null>(null);
  const [matchedSkills, setMatchedSkills] = useState<string[]>([]);
  const [missingSkills, setMissingSkills] = useState<string[]>([]);
  const [cvAdvice, setCvAdvice] = useState<string>("");
  const [analyzing, setAnalyzing] = useState(false);
  const [hasResume, setHasResume] = useState(false);
  const [profileIncomplete, setProfileIncomplete] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [showOptimizeModal, setShowOptimizeModal] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [isPremium, setIsPremium] = useState(false);
  const [premiumLoaded, setPremiumLoaded] = useState(false);
  const [quotaRemaining, setQuotaRemaining] = useState<number | null>(null);
  const [analysisFeedback, setAnalysisFeedback] = useState<"up" | "down" | null>(null);
  const [lowConfidence, setLowConfidence] = useState(false);
  const [analysisCached, setAnalysisCached] = useState(false);
  const [analyzedAt, setAnalyzedAt] = useState<string | null>(null);
  const [needsDescription, setNeedsDescription] = useState(false);
  const [pastedDescription, setPastedDescription] = useState("");
  const [jobsBackHref, setJobsBackHref] = useState("/jobs");
  const [cvOptimization, setCvOptimization] = useState<{
    content: string[];
    format: string[];
    atsTips: string[];
    keywordsToAdd: string[];
    phrasesToUse: string[];
  } | null>(null);
  const [aiNarrative, setAiNarrative] = useState<{
    strengths: string;
    gaps: string;
    recommendation: string;
  } | null>(null);
  const savingRef = useRef(false);
  const trackingRef = useRef(false);

  const jobId = useMemo(() => {
    if (!params?.id) return "";
    return Array.isArray(params.id) ? params.id[0] : params.id;
  }, [params]);

  useEffect(() => {
    fetch("/api/user/premium")
      .then((r) => r.ok ? r.json() : null)
      .then((d) => { if (d?.isPremium !== undefined) setIsPremium(d.isPremium); })
      .catch(() => {})
      .finally(() => setPremiumLoaded(true));
  }, []);

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(JOBS_LIST_STORAGE_KEY);
      if (stored?.startsWith("/jobs")) setJobsBackHref(stored);
    } catch {
      // private mode
    }
  }, []);

  const handleOptimizeClick = () => {
    if (!isPremium) {
      setShowPaywall(true);
      return;
    }
    if (!aiEnabled || !cvOptimization) {
      toast.error(
        aiEnabled
          ? "Run an analysis first so we can tailor CV changes to this role."
          : "AI is unavailable, so there is nothing to optimize yet. Re-analyse when it is back — no credit was used.",
      );
      return;
    }
    setShowOptimizeModal(true);
  };

  const analyzeFit = useCallback(
    async (jobData: Job, force = false, descriptionOverride?: string) => {
      if (!userId) return;
      setAnalyzing(true);
      setAnalysisFeedback(null);
      try {
        const response = await fetch("/api/jobs/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jobId: jobData.id,
            jobTitle: jobData.title,
            companyName: jobData.companyName,
            jobDescription: descriptionOverride || jobData.description,
            force,
          }),
        });
        if (response.status === 402) {
          setShowPaywall(true);
          analytics.paywallShown("job_analysis");
          return;
        }
        const data = await response.json();
        if (data.needsDescription) {
          setNeedsDescription(true);
          return;
        }
        setNeedsDescription(false);
        if (descriptionOverride) {
          setJob((prev) => (prev ? { ...prev, description: descriptionOverride } : prev));
        }
        if (data.analysis) {
          setFitScore(data.analysis.fitScore);
          setMatchedSkills(data.analysis.matchedSkills || []);
          setMissingSkills(data.analysis.missingSkills || []);
          setCvAdvice(data.analysis.cvAdvice || "");
          setHasResume(data.analysis.hasResume);
          setProfileIncomplete(data.analysis.profileIncomplete || false);
          setAiEnabled(data.analysis.aiEnabled);
          setCvOptimization(data.analysis.cvOptimization || null);
          setAiNarrative(data.analysis.aiNarrative || null);
          if (data.analysis.isPremium !== undefined) setIsPremium(data.analysis.isPremium);
          if (data.analysis.quota?.remaining !== undefined) setQuotaRemaining(data.analysis.quota.remaining);
          setLowConfidence(!!data.analysis.lowConfidence);
          setAnalysisCached(!!data.analysis.cached);
          setAnalyzedAt(data.analysis.analyzedAt ?? null);
          if (!data.analysis.cached) {
            analytics.jobAnalyzed({
              score: data.analysis.fitScore,
              jobTitle: jobData.title,
              isPremium: data.analysis.isPremium ?? false,
            });
            if (data.analysis.aiEnabled === false) {
              toast.message("Keyword estimate only — AI is unavailable. No credit was used.");
            }
          }
        } else if (data.error) {
          toast.error(data.message || data.error || "Could not analyse this job.");
        }
      } catch (error) {
        console.error("Error analyzing fit:", error);
        toast.error("Could not analyse this job. Try again in a moment.");
      } finally {
        setAnalyzing(false);
      }
    },
    [userId, analytics],
  );

  const checkApplication = useCallback(
    async (targetJobId: string) => {
      if (!userId) return;
      try {
        const response = await fetch("/api/applications");
        const data = await response.json();
        const applied = data.applications?.some(
          (app: { jobId: string }) => app.jobId === targetJobId,
        );
        setHasApplied(applied);
      } catch (error) {
        console.error("Error checking application:", error);
      }
    },
    [userId],
  );

  const fetchJobFromAPI = useCallback(async () => {
    if (!jobId) {
      setLoading(false);
      return;
    }

    try {
      const response = await fetch(
        `/api/jobs?jobId=${encodeURIComponent(jobId)}`,
      );
      const data = await response.json();
      if (data.job) {
        const next = coerceFeedJob(data.job as Record<string, unknown>) as Job | null;
        if (!next) return;
        setJob(next);
        checkApplication(next.id);
        analyzeFit(next);
      }
    } catch (error) {
      console.error("Error fetching job:", error);
    } finally {
      setLoading(false);
    }
  }, [analyzeFit, checkApplication, jobId]);

  useEffect(() => {
    if (!jobId) {
      setLoading(false);
      return;
    }

    let cachedJob: Job | null = null;

    if (typeof window !== "undefined") {
      try {
        const existing = sessionStorage.getItem("dashboard-job-cache");
        const cache = existing ? JSON.parse(existing) : {};
        const raw = cache[jobId] ?? null;
        cachedJob = raw ? (coerceFeedJob(raw as Record<string, unknown>) as Job | null) : null;
      } catch (error) {
        console.error("Error reading cached job:", error);
      }
    }

    if (cachedJob) {
      setJob(cachedJob);
      setLoading(false);
      checkApplication(cachedJob.id);
      analyzeFit(cachedJob);
      return;
    }

    fetchJobFromAPI();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  const applicationHref = jobApplicationHref(job?.applicationUrl);
  const handleTrackApplication = async () => {
    if (!userId || !job || hasApplied || trackingRef.current) return;
    trackingRef.current = true;
    setApplying(true);
    try {
      const response = await fetch("/api/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: job.id,
          jobTitle: job.title,
          companyName: job.companyName,
          location: job.location,
          workMode: job.workMode,
        }),
      });

      if (response.ok) {
        setHasApplied(true);
        analytics.applicationTracked("Applied");
        toast.success("Application tracked");
      } else {
        const data = await response.json();
        toast.error(data.error || "Failed to track application");
      }
    } catch {
      toast.error("Failed to track application");
    } finally {
      trackingRef.current = false;
      setApplying(false);
    }
  };

  const toggleSave = async () => {
    if (!userId || !job) return;
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      const response = await fetch("/api/jobs/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jobId: job.id,
          title: job.title,
          companyName: job.companyName,
          location: job.location,
          country: job.country,
          workMode: job.workMode,
          description: job.description || null,
          applicationUrl: job.applicationUrl,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setJob({ ...job, isSaved: data.saved });
        toast.success(data.saved ? "Job saved!" : "Job removed from saved");
      }
    } catch (error) {
      console.error("Error saving job:", error);
    } finally {
      savingRef.current = false;
    }
  };

  const formatDate = (dateString: unknown) => {
    const d = new Date(asPlainText(dateString));
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  };

  // Job sources send raw enums like "part_time" / "FULL_TIME" — humanize
  // before display so internals never leak into the UI.
  const formatLabel = (value?: unknown) => {
    const text = asPlainText(value);
    if (!text) return "";
    return text
      .replace(/[_-]+/g, " ")
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  };

  const formatSalary = (min?: unknown, max?: unknown, country?: string) => {
    const minN = asFiniteNumber(min);
    const maxN = asFiniteNumber(max);
    if (minN == null && maxN == null) return null;

    const currencyMap: Record<string, string> = {
      ZA: "R",
      AFRICA: "$",
      GH: "GH₵",
      NG: "₦",
      KE: "KSh",
      EU: "€",
      USA: "$",
      UK: "£",
      ASIA: "$",
      GLOBAL: "$",
    };

    const currency = currencyMap[country || "GLOBAL"] || "$";
    const format = (n: number) =>
      currency + (n >= 1000 ? `${(n / 1000).toFixed(0)}K` : n.toString());

    if (minN != null && maxN != null) return `${format(minN)} - ${format(maxN)}`;
    if (minN != null) return `From ${format(minN)}`;
    if (maxN != null) return `Up to ${format(maxN)}`;
    return null;
  };

  const getFitVerdict = (score: number) => {
    if (score >= 80) return "Strong Match";
    if (score >= 60) return "Good Fit";
    if (score >= 40) return "Partial Match";
    return "Reach Position";
  };

  const getFitColor = (score: number) => {
    if (score >= 80) return { bg: "bg-purple-500/20", text: "text-purple-400", bar: "bg-gradient-to-r from-purple-500 to-cyan-500" };
    if (score >= 60) return { bg: "bg-amber-500/20", text: "text-amber-400", bar: "bg-gradient-to-r from-amber-500 to-orange-500" };
    return { bg: "bg-red-500/20", text: "text-red-400", bar: "bg-gradient-to-r from-red-500 to-rose-500" };
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="agent-card p-8">
          <div className="animate-pulse space-y-4">
            <div className="h-8 w-1/3 rounded bg-zinc-800" />
            <div className="h-6 w-1/4 rounded bg-zinc-800" />
            <div className="h-32 w-full rounded bg-zinc-800" />
          </div>
        </div>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="max-w-3xl mx-auto">
        <div className="agent-card p-8 text-center">
          <div className="h-16 w-16 mx-auto rounded-xl bg-red-500/20 flex items-center justify-center mb-4">
            <svg className="h-8 w-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
            </svg>
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">Job Not Found</h1>
          <p className="mono text-sm text-zinc-500 mb-6">
            This job may have expired or been removed.
          </p>
          <Link href={jobsBackHref} className="agent-button inline-flex">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back to Jobs
          </Link>
        </div>
      </div>
    );
  }

  const fitColor = fitScore !== null ? getFitColor(fitScore) : null;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <Link
        href={jobsBackHref}
        className="inline-flex items-center gap-2 mono text-sm text-zinc-500 hover:text-purple-400 transition-colors"
      >
        <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        Back to Jobs
      </Link>

      <div className="agent-card p-6 animate-fade-up">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1 min-w-0">
            <h1 className="text-2xl font-bold text-white truncate">{job.title}</h1>
            <p className="mono text-sm text-zinc-400 mt-1">{job.companyName}</p>
            {job.salaryMin != null || job.salaryMax != null ? (
              <p className="gradient-text mt-1 font-medium">
                {formatSalary(job.salaryMin, job.salaryMax, job.country)}
              </p>
            ) : null}
          </div>
          {userId && (
            <button
              onClick={toggleSave}
              className={`agent-button flex-shrink-0 ${job.isSaved ? "border-cyan-500/50 text-cyan-400" : ""}`}
            >
              <svg className="h-4 w-4" fill={job.isSaved ? "currentColor" : "none"} viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
              </svg>
              {job.isSaved ? "Saved" : "Save"}
            </button>
          )}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {[
            { icon: "M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z M15 11a3 3 0 11-6 0 3 3 0 016 0z", label: asPlainText(job.location) },
            { icon: "M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z", label: formatLabel(job.workMode) },
            { icon: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z", label: formatLabel(job.seniorityLevel) },
          ].filter((item) => item.label).map((item, i) => (
            <div key={i} className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-white/[0.04] border border-white/[0.06]">
              <svg className="h-3.5 w-3.5 text-zinc-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d={item.icon} />
              </svg>
              <span className="mono text-xs text-zinc-400">{item.label}</span>
            </div>
          ))}
        </div>

        <div className="mt-4 mono text-xs text-zinc-600">
          {[formatDate(job.postedAt), formatLabel(job.employmentType)].filter(Boolean).join(" · ")}
        </div>
      </div>

      {userId && (
        <ApplicationPackPanel
          key={job.id}
          jobId={job.id}
          jobTitle={job.title}
          companyName={job.companyName || ""}
          jobDescription={stripHtml(job.description)}
          isPremium={isPremium}
          premiumLoaded={premiumLoaded}
          fitScore={fitScore}
        />
      )}

      {analyzing && (
        <div className="agent-card p-6 animate-fade-up">
          <div className="flex items-center gap-4">
            <div className="h-10 w-10 rounded-lg bg-purple-500/20 flex items-center justify-center">
              <div className="h-4 w-4 rounded-full border-2 border-purple-500/30 border-t-purple-400 animate-spin" />
            </div>
            <div>
              <div className="text-sm text-white">Analyzing your CV</div>
              <div className="mono text-xs text-zinc-500">Computing match score...</div>
            </div>
          </div>
        </div>
      )}

      {!userId && (
        <div className="agent-card p-6 animate-fade-up">
          <div className="flex items-start gap-4">
            <div className="h-10 w-10 rounded-lg bg-purple-500/20 flex items-center justify-center flex-shrink-0">
              <svg className="h-5 w-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-medium text-white">Sign in for personalized analysis</h3>
              <p className="mono text-xs text-zinc-500 mt-1">Upload your CV and get AI-powered job fit analysis.</p>
              <Link href="/sign-in" className="agent-button mt-3 inline-flex">
                Sign In
              </Link>
            </div>
          </div>
        </div>
      )}

      {userId && !hasResume && !analyzing && fitScore === null && !needsDescription && (
        <div className="agent-card p-6 animate-fade-up border-amber-500/20">
          <div className="flex items-start gap-4">
            <div className="h-10 w-10 rounded-lg bg-amber-500/20 flex items-center justify-center flex-shrink-0">
              <svg className="h-5 w-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-medium text-amber-400">Upload your CV</h3>
              <p className="mono text-xs text-zinc-500 mt-1">Get match scores, skill gaps, and AI advice.</p>
              <Link href="/resumes" className="agent-button mt-3 inline-flex">
                Upload CV
              </Link>
            </div>
          </div>
        </div>
      )}

      {userId && needsDescription && !analyzing && fitScore === null && (
        <div className="agent-card p-6 animate-fade-up border-cyan-500/20">
          <div className="flex items-start gap-4">
            <div className="h-10 w-10 rounded-lg bg-cyan-500/20 flex items-center justify-center flex-shrink-0">
              <svg className="h-5 w-5 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7v8a2 2 0 002 2h6M8 7V5a2 2 0 012-2h4.586a1 1 0 01.707.293l4.414 4.414a1 1 0 01.293.707V15a2 2 0 01-2 2h-2M8 7H6a2 2 0 00-2 2v10a2 2 0 002 2h8a2 2 0 002-2v-2" />
              </svg>
            </div>
            <div className="flex-1">
              <h3 className="text-sm font-medium text-cyan-400">This listing came without the full advert</h3>
              <p className="mono text-xs text-zinc-500 mt-1 leading-relaxed">
                {job.source || "This source"} only shares the title. Open the posting, copy the requirements, and paste them here for a real score. No credit is used until there is something to analyse.
              </p>
              <textarea
                value={pastedDescription}
                onChange={(e) => setPastedDescription(e.target.value)}
                rows={6}
                placeholder="Paste the job requirements / responsibilities here…"
                className="agent-input mt-3 w-full text-xs"
              />
              <div className="mt-3 flex items-center gap-3 flex-wrap">
                <button
                  onClick={() => analyzeFit(job, true, pastedDescription.trim())}
                  disabled={pastedDescription.trim().length < 80}
                  className="agent-button-primary disabled:opacity-40"
                >
                  {isPremium ? "Analyse my fit" : "Analyse my fit · 1 credit"}
                </button>
                {job.applicationUrl && job.applicationUrl !== "#" && (
                  <a
                    href={job.applicationUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mono text-xs text-zinc-500 hover:text-cyan-400"
                  >
                    Open the posting →
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {profileIncomplete && fitScore !== null && !analyzing && (
        <div className="agent-card p-4 animate-fade-up border-amber-500/20 flex items-start gap-3">
          <svg className="h-4 w-4 text-amber-400 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p className="text-xs text-amber-300">
            Your profile is empty — fit score is based on job keywords only.{" "}
            <a href="/profile" className="underline hover:text-amber-200">Complete your profile</a> or{" "}
            <a href="/resumes" className="underline hover:text-amber-200">upload your CV</a> for accurate results.
          </p>
        </div>
      )}

      {fitScore !== null && !analyzing && (
        <div className="agent-card p-6 animate-fade-up">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-purple-500/20 flex items-center justify-center">
                <svg className="h-5 w-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                </svg>
              </div>
              <div>
                <span className="text-xs text-zinc-500">{aiEnabled ? "Fit Score" : "Keyword estimate"}</span>
                <div className="text-lg font-bold text-white">{getFitVerdict(fitScore)}</div>
              </div>
            </div>
            <div className={`px-3 py-1.5 rounded-lg ${fitColor?.bg}`}>
              <span className={`mono text-lg font-bold ${fitColor?.text}`}>{fitScore}%</span>
            </div>
          </div>

          <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
            <div className={`h-full rounded-full ${fitColor?.bar} transition-all duration-500`} style={{ width: `${fitScore}%` }} />
          </div>

          <p className="mt-2 text-xs text-zinc-400">Estimate based on available evidence, not a probability of getting an interview or offer.</p>

          {lowConfidence && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2">
              <svg className="h-4 w-4 text-amber-400 flex-shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
              <p className="text-xs text-amber-400/80">
                <span className="font-semibold text-amber-400">Low confidence</span> — this score is based on limited signals (few detectable skills in your CV, or a job advert with little extractable detail). Treat it as a rough guide, not a verdict.
              </p>
            </div>
          )}

          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {matchedSkills.length > 0 && (
              <div>
                <div className="text-xs text-zinc-500 mb-2 font-medium">Skills evidenced</div>
                <div className="flex flex-wrap gap-1.5">
                  {matchedSkills.map((skill, i) => (
                    <span key={i} className="px-2 py-1 rounded text-xs bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {missingSkills.length > 0 && (
              <div>
                <div className="text-xs text-zinc-500 mb-2 font-medium">Not clearly evidenced</div>
                <div className="flex flex-wrap gap-1.5">
                  {missingSkills.map((skill, i) => (
                    <span key={i} className="px-2 py-1 rounded text-xs bg-zinc-800 text-zinc-400 border border-zinc-700">
                      {skill}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <p className="mt-4 text-xs text-zinc-300">
            <strong className="text-cyan-300">One next step: </strong>
            {missingSkills[0]
              ? `If you have experience with ${missingSkills[0]}, add one bullet describing what you did and the outcome. If not, treat it as a gap—don’t claim it.`
              : "For a skill this role calls for, show one specific result or example in your CV."}
          </p>
          <div className="mt-4 pt-4 border-t border-zinc-800/50 flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-zinc-500 whitespace-nowrap">
                {hasResume ? "CV Analysis" : "Profile Analysis"}
              </span>
              {aiEnabled ? (
                <span className="px-2 py-0.5 rounded text-xs bg-purple-500/20 text-purple-400 border border-purple-500/30">
                  AI
                </span>
              ) : (
                <span
                  className="px-2 py-0.5 rounded text-xs bg-amber-500/10 text-amber-300 border border-amber-500/20"
                  title="Our AI is unavailable right now, so this is a keyword overlap only. No credit was used — re-analyse later for the full reading."
                >
                  Keyword estimate · AI unavailable
                </span>
              )}
              {!isPremium && quotaRemaining !== null && (
                <span className={`px-2 py-0.5 rounded mono text-xs border ${
                  quotaRemaining === 0
                    ? "bg-red-500/10 text-red-400 border-red-500/20"
                    : quotaRemaining === 1
                    ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                    : "bg-white/[0.04] text-zinc-500 border-white/[0.06]"
                } whitespace-nowrap`}>
                  {quotaRemaining} credit{quotaRemaining === 1 ? "" : "s"} left this month
                </span>
              )}
              {analysisCached && analyzedAt && (
                <span className="mono text-[10px] text-zinc-600 whitespace-nowrap">
                  Saved {formatDate(analyzedAt)} · free to revisit
                </span>
              )}
            </div>
            <button
              onClick={() => {
                if (!job) return;
                if (!isPremium && quotaRemaining === 0) {
                  setShowPaywall(true);
                  return;
                }
                analyzeFit(job, true);
              }}
              title={isPremium ? "Run a fresh analysis" : "Runs a fresh AI analysis · uses 1 credit"}
              className="mono text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 whitespace-nowrap flex-shrink-0"
            >
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
              {isPremium ? "Re-analyze" : "Re-analyze · 1 credit"}
            </button>
          </div>

          {/* Feedback row */}
          <div className="mt-3 pt-3 border-t border-zinc-800/30 flex items-center gap-3">
            <span className="text-xs text-zinc-600">Was this helpful?</span>
            {analysisFeedback ? (
              <span className="text-xs text-zinc-500">Thanks for the feedback.</span>
            ) : (
              <>
                <button
                  onClick={() => {
                    setAnalysisFeedback("up");
                    analytics.feedbackGiven({ sentiment: "up", context: "job_analysis" });
                  }}
                  className="flex items-center gap-1 text-xs text-zinc-500 hover:text-green-400 transition-colors"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M14 10h4.764a2 2 0 011.789 2.894l-3.5 7A2 2 0 0115.263 21h-4.017c-.163 0-.326-.02-.485-.06L7 20m7-10V5a2 2 0 00-2-2h-.095c-.5 0-.905.405-.905.905 0 .714-.211 1.412-.608 2.006L7 11v9m7-10h-2M7 20H5a2 2 0 01-2-2v-6a2 2 0 012-2h2.5" />
                  </svg>
                  Yes
                </button>
                <button
                  onClick={() => {
                    setAnalysisFeedback("down");
                    analytics.feedbackGiven({ sentiment: "down", context: "job_analysis" });
                  }}
                  className="flex items-center gap-1 text-xs text-zinc-500 hover:text-red-400 transition-colors"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M10 14H5.236a2 2 0 01-1.789-2.894l3.5-7A2 2 0 018.736 3h4.018a2 2 0 01.485.06l3.76.94m-7 10v5a2 2 0 002 2h.096c.5 0 .905-.405.905-.904 0-.715.211-1.413.608-2.008L17 13V4m-7 10h2m5-10h2a2 2 0 012 2v6a2 2 0 01-2 2h-2.5" />
                  </svg>
                  No
                </button>
              </>
            )}
            <div className="ml-auto flex items-center gap-2">
              <button
                onClick={() => {
                  const text = `I just scored ${fitScore}% fit for ${job?.title} at ${job?.companyName} on CareerOS 🎯\n\nCheck your own fit: https://careeros.live`;
                  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
                }}
                className="flex items-center gap-1 text-xs text-zinc-600 hover:text-green-400 transition-colors"
                title="Share on WhatsApp"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                </svg>
              </button>
              <button
                onClick={() => {
                  const text = `Just scored ${fitScore}% fit for ${job?.title} at ${job?.companyName} on @CareerOS_live 🎯\n\nCheck your own CV fit:`;
                  const url = "https://careeros.live";
                  window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url)}`, "_blank", "noopener,noreferrer");
                }}
                className="flex items-center gap-1 text-xs text-zinc-600 hover:text-sky-400 transition-colors"
                title="Share on X / Twitter"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.74l7.73-8.835L1.254 2.25H8.08l4.26 5.632zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
                </svg>
              </button>
            </div>
          </div>
        </div>
      )}

      {userId && job && !needsDescription && stripHtml(job.description).length >= 80 && (
        <CvFitComparison key={job.id} advert={stripHtml(job.description)} />
      )}

      {aiNarrative && (
        <div className="agent-card p-5 animate-fade-up border-cyan-500/20">
          <div className="flex items-center gap-2 mb-3">
            <span className="text-xs font-medium text-cyan-400">AI Analysis</span>
            <span className="px-2 py-0.5 rounded text-xs bg-cyan-500/10 text-cyan-500 border border-cyan-500/20">Agent</span>
          </div>
          <div className="space-y-2 mono text-xs text-zinc-300">
            <p><span className="text-green-400">Strengths: </span>{aiNarrative.strengths}</p>
            <p><span className="text-amber-400">Gaps: </span>{aiNarrative.gaps}</p>
            <p><span className="text-purple-400">Verdict: </span>{aiNarrative.recommendation}</p>
          </div>
        </div>
      )}

      {cvAdvice && (
        <div className="agent-card p-6 animate-fade-up border-amber-500/20">
          <div className="flex items-start gap-4">
            <div className="h-10 w-10 rounded-lg bg-amber-500/20 flex items-center justify-center flex-shrink-0">
              <svg className="h-5 w-5 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <div className="flex-1">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-medium text-amber-400">CV Advice</h3>
                {!isPremium && (
                  <span className="px-2 py-0.5 rounded text-xs bg-purple-500/20 text-purple-400 border border-purple-500/30">
                    Premium
                  </span>
                )}
              </div>
              <p className="mono text-xs text-zinc-400 mt-2 leading-relaxed">{cvAdvice}</p>
              <button
                onClick={handleOptimizeClick}
                disabled={isPremium && (!aiEnabled || !cvOptimization)}
                title={
                  isPremium && !aiEnabled
                    ? "Needs a full AI analysis — unavailable right now"
                    : isPremium && !cvOptimization
                      ? "Run an analysis first"
                      : undefined
                }
                className="agent-button mt-3 inline-flex disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isPremium ? (
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                ) : (
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                )}
                {isPremium ? "Optimize CV" : "Unlock Optimization"}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="agent-card p-6 animate-fade-up">
        <p className="section-label">Job Description</p>
        {stripHtml(job.description || "").trim().length > 0 ? (
          <div className="text-sm text-zinc-300 whitespace-pre-wrap leading-relaxed">
            {stripHtml(job.description)}
          </div>
        ) : (
          <p className="mono text-xs text-zinc-500 leading-relaxed">
            {`${(job.source || "This source").replace(/^./, (c) => c.toUpperCase())} didn't include the advert text in its feed. The full description, requirements and salary are on the original posting.`}
          </p>
        )}
      </div>

      <div className="agent-card p-6 animate-fade-up">
        <div className="flex flex-wrap gap-3">
          {applicationHref && (
            <a
              href={applicationHref}
              target="_blank"
              rel="noopener noreferrer"
              className="agent-button-primary justify-center"
            >
              Open original posting <span aria-hidden="true">↗</span>
            </a>
          )}
          {hasApplied ? (
            <Link href="/applications" className="agent-button justify-center">View application tracker</Link>
          ) : (
            <button
              type="button"
              onClick={() => void handleTrackApplication()}
              disabled={applying}
              className="agent-button justify-center"
            >
              {applying ? "Saving…" : "Mark as applied"}
            </button>
          )}
          <Link href={jobAlertHref(job)} className="agent-button justify-center">Alert for similar jobs</Link>
        </div>
        {!hasApplied && (
          <p className="text-xs text-zinc-400 mt-3">
            Apply on the employer’s site, then mark this job as applied. Opening it alone does not create a tracker entry.
          </p>
        )}
      </div>

      <PaywallModal
        isOpen={showPaywall}
        onClose={() => setShowPaywall(false)}
        feature="job_analysis"
        title="Monthly limit reached"
      />

      {showOptimizeModal && cvOptimization && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-2xl my-8 animate-fade-up">
            <div className="rounded-2xl border border-white/[0.08] bg-[#0d0d18] overflow-hidden">
              <div className="h-px w-full bg-gradient-to-r from-transparent via-purple-500/40 to-transparent" />
              <div className="p-5 border-b border-white/[0.06] flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">CV Optimization</h2>
                  <p className="mono text-xs text-zinc-500 mt-0.5">tailored for {job?.title}</p>
                </div>
                <button
                  onClick={() => setShowOptimizeModal(false)}
                  className="rounded-lg p-1.5 text-zinc-500 hover:text-white hover:bg-white/[0.06] transition-colors"
                >
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>

              <div className="p-5 space-y-5">
                {cvOptimization.content.length > 0 && (
                  <div>
                    <p className="section-label text-purple-400/70">Content Changes</p>
                    <ul className="space-y-2">
                      {cvOptimization.content.map((tip, i) => (
                        <li key={i} className="flex items-start gap-2.5 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                          <span className="text-purple-400 mt-0.5 flex-shrink-0">→</span>
                          <span className="mono text-xs text-zinc-400 leading-relaxed">{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {cvOptimization.keywordsToAdd.length > 0 && (
                  <div>
                    <p className="section-label text-cyan-400/70">Keywords to Add</p>
                    <div className="flex flex-wrap gap-1.5">
                      {cvOptimization.keywordsToAdd.map((keyword, i) => (
                        <span key={i} className="px-2.5 py-1 rounded-lg text-xs bg-cyan-500/10 text-cyan-300 border border-cyan-500/20 mono">
                          {keyword}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {cvOptimization.phrasesToUse.length > 0 && (
                  <div>
                    <p className="section-label text-amber-400/70">Power Phrases</p>
                    <div className="space-y-2">
                      {cvOptimization.phrasesToUse.map((phrase, i) => (
                        <div key={i} className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/20">
                          <span className="mono text-xs text-amber-300">&ldquo;{phrase}&rdquo;</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {cvOptimization.format.length > 0 && (
                  <div>
                    <p className="section-label text-green-400/70">Format Tips</p>
                    <ul className="space-y-2">
                      {cvOptimization.format.map((tip, i) => (
                        <li key={i} className="flex items-start gap-2.5 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06]">
                          <span className="text-green-400 mt-0.5 flex-shrink-0">→</span>
                          <span className="mono text-xs text-zinc-400 leading-relaxed">{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {cvOptimization.atsTips.length > 0 && (
                  <div>
                    <p className="section-label text-red-400/70">ATS Optimisation</p>
                    <ul className="space-y-2">
                      {cvOptimization.atsTips.map((tip, i) => (
                        <li key={i} className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/5 border border-red-500/15">
                          <span className="text-red-400 mt-0.5 flex-shrink-0">!</span>
                          <span className="mono text-xs text-zinc-400 leading-relaxed">{tip}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="p-5 border-t border-white/[0.06] flex gap-3">
                <Link
                  href="/resumes"
                  onClick={() => setShowOptimizeModal(false)}
                  className="flex-1 agent-button-primary text-center justify-center press-scale"
                >
                  Update My CV
                </Link>
                <button
                  onClick={() => { setShowOptimizeModal(false); analyzeFit(job!, true); }}
                  className="flex-1 agent-button text-center justify-center press-scale"
                >
                  Re-analyze
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
