"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { toast } from "sonner";
import { usePostHog } from "posthog-js/react";
import {
  applicationPackAnalytics,
  applicationPackIntro,
  assembleApplicationPack,
  assertPackStaysOnDevice,
  formatStructuredCv,
  isStrongMatch,
  packGeneratorCalls,
  preferredCvText,
  readStructuredCv,
  settleApplicationPack,
  type PackPieceResult,
  type PackQuota,
  type PackStructuredCv,
  type SavedResumeRef,
} from "@/lib/application-pack";
import {
  clearApplicationPackSession,
  readApplicationPackSession,
  writeApplicationPackSession,
} from "@/lib/application-pack-session";

const PackPdf = dynamic(() => import("@/components/application-pack-pdf"), { ssr: false });

type Phase = "idle" | "preparing" | "review" | "approved";

interface ApplicationPackPanelProps {
  jobId: string;
  jobTitle: string;
  companyName: string;
  jobDescription: string;
  isPremium: boolean;
  premiumLoaded: boolean;
  fitScore: number | null;
}

interface PieceResults {
  cv: PackPieceResult;
  letter: PackPieceResult;
  quota: PackQuota;
}

async function loadSavedResumes(): Promise<SavedResumeRef[]> {
  try {
    const response = await fetch("/api/user/resumes");
    if (!response.ok) return [];
    const data: unknown = await response.json();
    if (!data || typeof data !== "object" || !("resumes" in data)) return [];
    const resumes = (data as { resumes?: unknown }).resumes;
    return Array.isArray(resumes) ? resumes as SavedResumeRef[] : [];
  } catch {
    return [];
  }
}

async function postJson(path: string, body: unknown): Promise<{ status: number; data: Record<string, unknown> | null }> {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  try {
    const parsed: unknown = await response.json();
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { status: response.status, data: parsed as Record<string, unknown> };
    }
  } catch {
    // The status code is enough. Response text is not logged.
  }
  return { status: response.status, data: null };
}

function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export default function ApplicationPackPanel({
  jobId,
  jobTitle,
  companyName,
  jobDescription,
  isPremium,
  premiumLoaded,
  fitScore,
}: ApplicationPackPanelProps) {
  const posthog = usePostHog();
  const preparingRef = useRef(false);
  const [storageReady, setStorageReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [cvBody, setCvBody] = useState("");
  const [cvBaseline, setCvBaseline] = useState("");
  const [structured, setStructured] = useState<PackStructuredCv | null>(null);
  const [letter, setLetter] = useState("");
  const [cvMessage, setCvMessage] = useState<string | null>(null);
  const [letterMessage, setLetterMessage] = useState<string | null>(null);
  const [results, setResults] = useState<PieceResults | null>(null);

  const employer = companyName.trim() || "the employer";
  const strong = isStrongMatch(fitScore);
  const bothReady = Boolean(cvBody.trim() && letter.trim());
  const somethingReady = Boolean(cvBody.trim() || letter.trim());
  const pdfReady = Boolean(structured && cvBody && cvBody === cvBaseline);
  const approveLabel = bothReady ? "Approve both" : cvBody.trim() ? "Approve CV" : "Approve letter";

  const capture = (outcome: "prepared" | "approved" | "discarded", pieces: PieceResults) => {
    posthog?.capture("application_pack", applicationPackAnalytics({ ...pieces, outcome }));
  };

  useEffect(() => {
    try {
      const stored = readApplicationPackSession(sessionStorage, jobId);
      if (stored) {
        setPhase(stored.phase);
        setCvBody(stored.cvBody);
        setCvBaseline(stored.cvBaseline);
        setStructured(stored.structured);
        setLetter(stored.letter);
        setCvMessage(stored.cvMessage);
        setLetterMessage(stored.letterMessage);
        setResults(stored.results);
      }
    } catch {
      // This tab has no storage. The pack still works until the user leaves.
    } finally {
      setStorageReady(true);
    }
  }, [jobId]);

  useEffect(() => {
    if (!storageReady || (phase !== "review" && phase !== "approved") || !results) return;
    try {
      writeApplicationPackSession(sessionStorage, jobId, {
        phase,
        cvBody,
        cvBaseline,
        structured,
        letter,
        cvMessage,
        letterMessage,
        results,
      });
    } catch {
      // A full tab store must not block reading or editing the pack on screen.
    }
  }, [
    storageReady,
    jobId,
    phase,
    cvBody,
    cvBaseline,
    structured,
    letter,
    cvMessage,
    letterMessage,
    results,
  ]);

  const prepare = async () => {
    if (preparingRef.current || !premiumLoaded) return;
    preparingRef.current = true;
    setPhase("preparing");
    try {
      const plan = assembleApplicationPack({
        isPremium,
        cvText: preferredCvText(await loadSavedResumes()),
        jobTitle,
        companyName,
        jobDescription,
      });
      assertPackStaysOnDevice(plan);

      let cvResult: PackPieceResult = plan.cv.status === "ready" ? "failed" : plan.cv.status;
      let letterResult: PackPieceResult = plan.coverLetter.status === "ready" ? "failed" : plan.coverLetter.status;
      let nextCv = "";
      let nextBaseline = "";
      let nextStructured: PackStructuredCv | null = null;
      let nextLetter = "";
      let nextCvMessage: string | null = plan.cv.status === "premium_required"
        ? "A CV tailored to this job is Premium. The cover letter in this pack is the free part."
        : plan.cv.status === "missing_cv"
          ? "Upload a CV before CareerOS can tailor one. The cover letter can still use your profile."
          : null;
      let nextLetterMessage: string | null = plan.coverLetter.status === "missing_job"
        ? "This job needs a title and a company before a cover letter can be written."
        : null;

      await Promise.all(packGeneratorCalls(plan).map(async (call) => {
        try {
          const { status, data } = await postJson(call.path, call.body);
          if (call.path === "/api/cv-regenerate") {
            const parsed = status === 200 ? readStructuredCv(data?.cvData) : null;
            const text = parsed ? formatStructuredCv(parsed) : "";
            if (parsed && text) {
              nextStructured = parsed;
              nextCv = text;
              nextBaseline = text;
              nextCvMessage = null;
              cvResult = "ready";
              return;
            }
            cvResult = status === 403 ? "premium_required" : status === 503 ? "unavailable" : "failed";
            nextCvMessage = cvResult === "unavailable"
              ? "The AI is unavailable, so the tailored CV was not written."
              : cvResult === "premium_required"
                ? "A CV tailored to this job is Premium."
                : "The tailored CV could not be written. Your saved CV was not changed.";
            return;
          }

          const written = status === 200 && typeof data?.coverLetter === "string" ? data.coverLetter.trim() : "";
          if (written) {
            nextLetter = written;
            nextLetterMessage = null;
            letterResult = "ready";
            return;
          }
          if (status === 402) {
            letterResult = "quota";
            nextLetterMessage = "Monthly AI credits are used up, so this pack has no cover letter.";
            return;
          }
          if (status === 503) {
            letterResult = "unavailable";
            nextLetterMessage = "The AI is unavailable, so this pack has no cover letter. No credit was used.";
            return;
          }
          letterResult = "failed";
          nextLetterMessage = "The cover letter could not be written.";
        } catch {
          if (call.path === "/api/cv-regenerate") {
            cvResult = "failed";
            nextCvMessage = "The tailored CV could not be written. Your saved CV was not changed.";
          } else {
            letterResult = "failed";
            nextLetterMessage = "The cover letter could not be written.";
          }
        }
      }));

      const pieces = { cv: cvResult, letter: letterResult, quota: plan.coverLetter.quota };
      setStructured(nextStructured);
      setCvBody(nextCv);
      setCvBaseline(nextBaseline);
      setLetter(nextLetter);
      setCvMessage(nextCvMessage);
      setLetterMessage(nextLetterMessage);
      setResults(pieces);
      setPhase("review");
      capture("prepared", pieces);
    } catch {
      setPhase("idle");
      toast.error("The application pack could not be prepared.");
    } finally {
      preparingRef.current = false;
    }
  };

  const approve = () => {
    const outcome = settleApplicationPack("approve");
    if (outcome.submitted || outcome.contactedEmployer || outcome.persisted) return;
    setPhase("approved");
    if (results) capture("approved", results);
    toast.success("Approved for you. Nothing was submitted.");
  };

  const discard = () => {
    const outcome = settleApplicationPack("discard");
    if (outcome.submitted || outcome.contactedEmployer || outcome.persisted) return;
    if (results) capture("discarded", results);
    try { clearApplicationPackSession(sessionStorage, jobId); } catch { /* the on-screen copy is still dropped */ }
    setPhase("idle");
    setCvBody("");
    setCvBaseline("");
    setStructured(null);
    setLetter("");
    setCvMessage(null);
    setLetterMessage(null);
    setResults(null);
    toast.success("Discarded. Removed from this tab. Nothing was saved to your account or sent.");
  };

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.error("Could not copy. Select the text and copy it yourself.");
    }
  };

  return (
    <section className="agent-card p-6 animate-fade-up" aria-labelledby="application-pack-heading">
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h2 id="application-pack-heading" className="text-base font-bold text-white">Application pack</h2>
          <p className="text-sm text-zinc-400 mt-1 leading-relaxed max-w-xl">
            {applicationPackIntro({ isPremium, premiumLoaded, strong })}
          </p>
        </div>
        <span className="px-2 py-0.5 rounded text-xs bg-zinc-800 text-zinc-300 border border-zinc-700 whitespace-nowrap">
          Not submitted
        </span>
      </div>

      <p className="mt-3 text-xs text-zinc-500 leading-relaxed">
        CareerOS does not submit an application or contact {employer}. Apply on the employer’s site yourself if you decide to.
      </p>

      {premiumLoaded && (
        <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
          {isPremium
            ? "Premium includes the tailored CV and the cover letter."
            : "A free account prepares the cover letter with 1 monthly AI credit. The tailored CV is Premium."}
        </p>
      )}

      {phase === "idle" && storageReady && (
        <button
          type="button"
          onClick={() => void prepare()}
          disabled={!premiumLoaded}
          className="agent-button-primary mt-4 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {premiumLoaded
            ? (isPremium ? "Prepare application pack" : "Prepare application pack · 1 credit")
            : "Checking your plan…"}
        </button>
      )}

      {phase === "preparing" && (
        <div className="mt-4 flex items-center gap-3" aria-live="polite">
          <div className="h-4 w-4 rounded-full border-2 border-purple-500/30 border-t-purple-400 animate-spin" />
          <p className="text-sm text-zinc-300">Preparing your pack…</p>
        </div>
      )}

      {(phase === "review" || phase === "approved") && (
        <div className="mt-5 space-y-5">
          {phase === "approved" && (
            <div className="rounded-xl border border-green-500/30 bg-green-500/10 px-4 py-3" role="status">
              <p className="text-sm text-green-300">
                Approved for you to copy or download. CareerOS did not submit this application and did not contact {employer}. This pack stays in this browser tab until you discard it, sign out, or close the tab.
              </p>
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            <DocumentSlot
              label="Tailored CV"
              value={cvBody}
              message={cvMessage}
              readOnly={phase === "approved"}
              onChange={setCvBody}
            >
              {results?.cv === "premium_required" && (
                <Link href="/pricing" className="agent-button mt-3 inline-flex">See Premium</Link>
              )}
              {results?.cv === "missing_cv" && (
                <Link href="/resumes" className="agent-button mt-3 inline-flex">Upload CV</Link>
              )}
            </DocumentSlot>
            <DocumentSlot
              label="Cover letter"
              value={letter}
              message={letterMessage}
              readOnly={phase === "approved"}
              onChange={setLetter}
            >
              {results?.letter === "quota" && (
                <Link href="/pricing" className="agent-button mt-3 inline-flex">See Premium</Link>
              )}
            </DocumentSlot>
          </div>

          {(cvBody.trim() || letter.trim()) && (
            <div className="flex flex-wrap gap-2">
              {cvBody.trim() && (
                <>
                  <button type="button" onClick={() => void copyText(cvBody)} className="agent-button">Copy CV</button>
                  <button type="button" onClick={() => downloadText("tailored-cv.txt", cvBody)} className="agent-button">Download CV</button>
                  {pdfReady && structured && <PackPdf data={structured} />}
                </>
              )}
              {letter.trim() && (
                <>
                  <button type="button" onClick={() => void copyText(letter)} className="agent-button">Copy letter</button>
                  <button type="button" onClick={() => downloadText("cover-letter.txt", letter)} className="agent-button">Download letter</button>
                </>
              )}
            </div>
          )}

          {pdfReady && phase === "review" && (
            <p className="text-xs text-zinc-500">The PDF matches the generated CV. Editing the text switches the download to that edited text.</p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            {phase === "review" ? (
              <button
                type="button"
                onClick={approve}
                disabled={!somethingReady}
                className="agent-button-primary disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {approveLabel}
              </button>
            ) : (
              <button type="button" onClick={() => setPhase("review")} className="agent-button">
                Keep editing
              </button>
            )}
            <button type="button" onClick={discard} className="agent-button">
              Discard pack
            </button>
          </div>
          {phase === "review" && (
            <p className="text-xs text-zinc-500">
              {somethingReady
                ? "Approving keeps this pack in this browser tab for this job. Nothing is saved to your account and nothing is sent. Closing the tab or signing out removes it."
                : "Nothing was written to approve. You can discard this pack."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function DocumentSlot({
  label,
  value,
  message,
  readOnly,
  onChange,
  children,
}: {
  label: string;
  value: string;
  message: string | null;
  readOnly: boolean;
  onChange: (value: string) => void;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
      <h3 className="text-sm font-medium text-white">{label}</h3>
      {message && <p className="mt-2 text-xs text-zinc-400 leading-relaxed">{message}</p>}
      {children}
      {value ? (
        <textarea
          value={value}
          onChange={(event) => onChange(event.target.value)}
          readOnly={readOnly}
          rows={14}
          aria-label={label}
          className="agent-input mt-3 w-full resize-y text-sm leading-relaxed"
        />
      ) : null}
    </div>
  );
}
