"use client";

import { useEffect, useRef, useState } from "react";
import { clearLegacyFitPreview, FIT_PREVIEW_KEY, saveFitPreview } from "@/lib/fit-journey";
import Link from "next/link";
import { Show } from "@clerk/nextjs";
import { usePostHog } from "posthog-js/react";

interface PreviewResult {
  fitScore: number;
  verdict: string;
  matchedSkills: string[];
  missingCount: number;
  teaser: string;
}

const EXAMPLE_RESULT: PreviewResult = {
  fitScore: 75,
  verdict: "Good fit, one gap",
  matchedSkills: ["Excel", "SQL", "Weekly reporting"],
  missingCount: 1,
  teaser: "The Data Analyst advert asks for Power BI dashboards. The CV shows spreadsheet reports and SQL queries, but not a Power BI dashboard.",
};

function ScoreRing({ score }: { score: number }) {
  const dash = (score / 100) * 264;
  const color = score >= 70 ? "#22c55e" : score >= 45 ? "#f59e0b" : "#ef4444";
  return (
    <svg width="120" height="120" viewBox="0 0 100 100" role="img" aria-label={`${score}% estimated fit`}>
      <circle cx="50" cy="50" r="42" fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="7" />
      <circle
        cx="50" cy="50" r="42" fill="none" stroke={color} strokeWidth="7" strokeLinecap="round"
        strokeDasharray={`${dash} 264`} transform="rotate(-90 50 50)"
        style={{ transition: "stroke-dasharray 1s ease" }}
      />
      <text x="50" y="54" textAnchor="middle" fill="#fafafa" fontSize="24" fontWeight="700">{score}%</text>
    </svg>
  );
}

export default function LeadMagnet() {
  const posthog = usePostHog();
  const [step, setStep] = useState<"job" | "cv" | "result">("job");
  const [jobText, setJobText] = useState("");
  const [cvText, setCvText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [isExample, setIsExample] = useState(false);
  const focusTarget = useRef<HTMLElement | null>(null);
  const previousStep = useRef(step);
  const startedInput = useRef(false);

  useEffect(() => {
    if (previousStep.current !== step) {
      previousStep.current = step;
      focusTarget.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    try { clearLegacyFitPreview(localStorage); } catch { /* storage may be disabled */ }
  }, []);

  const runPreview = async () => {
    if (cvText.trim().length < 150) {
      setError("Paste more of your CV — at least your skills and recent experience.");
      return;
    }
    if (loading) return;
    setError("");
    setLoading(true);
    posthog?.capture("fit_preview_started");
    try {
      const res = await fetch("/api/fit-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobText, cvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        posthog?.capture("fit_preview_failed", { reason: res.status === 429 ? "limit" : res.status === 400 ? "input" : "service" });
        setError(res.status === 429
          ? "Too many checks right now. Try again later, or go back to see the sample."
          : res.status >= 500
            ? "The checker isn’t available right now. Your text is still here; try again shortly."
            : data.error || "The check couldn’t run. Review your text and try again.");
        return;
      }
      setIsExample(false);
      setResult(data);
      setStep("result");
      posthog?.capture("fit_preview_completed");
      try {
        saveFitPreview(sessionStorage, data.fitScore, data.missingCount);
      } catch { /* browser storage may be disabled */ }
    } catch {
      posthog?.capture("fit_preview_failed", { reason: "network" });
      setError("Something went wrong — please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="fit-check" className="relative scroll-mt-20 overflow-hidden px-5 pb-14 pt-5 sm:px-6 sm:pb-20">
      <div className="absolute inset-0 bg-[#0a0a0f]" />
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[300px] bg-cyan-500/5 blur-[120px] rounded-full pointer-events-none" />

      <div className="relative mx-auto max-w-3xl text-center">
        <div className="inline-flex items-center gap-2 rounded-full bg-cyan-500/10 border border-cyan-500/20 px-4 py-1.5 mb-6">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 animate-pulse" />
          <span className="text-xs text-cyan-400 font-medium mono">Try it right now — no account needed</span>
        </div>

        <h2 className="font-display text-3xl sm:text-4xl font-bold text-white mb-4">
          Check your fit for <span className="gradient-text">a specific job</span>
        </h2>

        <p className="text-sm text-zinc-400 max-w-md mx-auto mb-8 leading-relaxed">
          See what matches, what your CV doesn’t show yet, and what you could improve.
        </p>

        <div className="agent-card p-4 sm:p-6 text-left border-cyan-500/20 max-w-xl mx-auto">
          {step === "job" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="mono text-[10px] font-bold text-cyan-400">STEP 1 OF 2</span>
                <span className="mono text-[10px] text-zinc-600">· the job</span>
              </div>
              <label htmlFor="fit-job-input" className="block text-sm font-semibold text-zinc-200">Job advert</label>
              <textarea
                id="fit-job-input"
                aria-describedby={error ? "fit-error" : undefined}
                aria-invalid={Boolean(error)}
                maxLength={8000}
                ref={(element) => { focusTarget.current = element; }}
                value={jobText}
                onFocus={() => {
                  if (!startedInput.current) {
                    startedInput.current = true;
                    posthog?.capture("fit_input_focused");
                  }
                }}
                onChange={(e) => { setJobText(e.target.value); if (error) setError(""); }}
                placeholder="Paste the job advert here — title, requirements, everything…"
                className="w-full h-32 bg-black/40 border border-white/[0.06] rounded-xl p-3 text-base text-white placeholder:text-zinc-600 focus:outline-none focus:border-cyan-500/40 transition-colors resize-none"
              />
              {error && <p id="fit-error" role="alert" className="text-sm text-amber-300">{error}</p>}
              <button
                onClick={() => {
                  if (jobText.trim().length < 100) {
                    setError("Paste the full job advert — at least a few sentences.");
                    return;
                  }
                  setError("");
                  posthog?.capture("fit_job_step_completed");
                  setStep("cv");
                }}
                className="w-full agent-button-primary justify-center py-3 text-xs font-bold press-scale"
              >
                Next: Add your CV →
              </button>
              <button type="button" className="w-full rounded-lg border border-white/10 py-2.5 text-sm text-zinc-300 hover:text-white"
                onClick={() => {
                  setError("");
                  setIsExample(true);
                  setResult(EXAMPLE_RESULT);
                  setStep("result");
                  posthog?.capture("fit_example_opened");
                }}>
                Not ready to paste? Try a sample result
              </button>
            </div>
          )}

          {step === "cv" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-1">
                <span className="mono text-[10px] font-bold text-cyan-400">STEP 2 OF 2</span>
                <span className="mono text-[10px] text-zinc-600">· your CV (just paste the text)</span>
              </div>
              <label htmlFor="fit-cv-input" className="block text-sm font-semibold text-zinc-200">CV text</label>
              <textarea
                id="fit-cv-input"
                aria-describedby={error ? "fit-privacy fit-error" : "fit-privacy"}
                aria-invalid={Boolean(error)}
                maxLength={15000}
                disabled={loading}
                ref={(element) => { focusTarget.current = element; }}
                value={cvText}
                onChange={(e) => { setCvText(e.target.value); if (error) setError(""); }}
                placeholder="Paste your CV text — skills, experience, education. Copy it straight from your document or LinkedIn…"
                className="w-full h-32 bg-black/40 border border-white/[0.06] rounded-xl p-3 text-base text-white placeholder:text-zinc-600 focus:outline-none focus:border-cyan-500/40 transition-colors resize-none"
              />
              <p id="fit-privacy" className="text-xs leading-relaxed text-zinc-400">Remove names, phone numbers, and addresses if they’re not needed. Your text is sent for scoring but isn’t carried over after sign-up. <Link href="/privacy" className="underline">Privacy</Link></p>
              {error && <p id="fit-error" role="alert" className="text-sm text-amber-300">{error}</p>}
              <div className="flex gap-2">
                <button
                  disabled={loading}
                  onClick={() => { setStep("job"); setError(""); }}
                  className="agent-button py-3 px-4 text-xs"
                >
                  ← Back
                </button>
                <button
                  onClick={runPreview}
                  disabled={loading}
                  className="flex-1 agent-button-primary justify-center py-3 text-xs font-bold press-scale disabled:opacity-50"
                >
                  {loading ? (
                    <>
                      <div className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      AI is scoring your fit…
                    </>
                  ) : (
                    "Score My Fit — Free"
                  )}
                </button>
              </div>
            </div>
          )}

          {step === "result" && result && (
            <div className="space-y-5 text-center py-2 animate-fade-up">
              <div className="flex flex-col items-center">
                <ScoreRing score={result.fitScore} />
                <h3 tabIndex={-1} ref={(element) => { focusTarget.current = element; }} className="mt-3 text-lg font-bold text-white">
                  {isExample ? "Example: Data Analyst" : result.verdict}
                </h3>
                {isExample && <p className="mt-1 text-sm font-medium text-cyan-200">Fictional advert and CV · illustrative score</p>}
                <p className="mt-1 text-xs text-zinc-400">A fit estimate is not a prediction of whether you’ll be hired.</p>
              </div>

              {result.matchedSkills.length > 0 && (
                <div>
                  <span className="mono text-[10px] text-zinc-500 uppercase tracking-wider">Evidence of a match:</span>
                  <div className="flex flex-wrap gap-2 justify-center mt-2">
                    {result.matchedSkills.map((kw) => (
                      <span key={kw} className="text-xs font-medium px-3 py-1.5 rounded-lg border bg-green-500/10 border-green-500/20 text-green-400">
                        ✓ {kw}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {result.missingCount > 0 && (
                <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.05] p-4 text-left">
                  <p className="text-sm text-amber-300 font-semibold mb-1.5">
                    {result.missingCount} requirement{result.missingCount !== 1 ? "s" : ""} not clearly evidenced
                  </p>
                  {result.teaser && (
                    <p className="text-xs text-zinc-400 leading-relaxed mb-3">{result.teaser}</p>
                  )}
                  <p className="text-xs text-amber-300 mt-2">Next step: If you have relevant experience, add one CV bullet naming the tool you used, what you did, and the result.</p>
                </div>
              )}

              <div className="h-px w-full bg-white/[0.06]" />

              {isExample ? (
                <button type="button" onClick={() => { setResult(null); setIsExample(false); setStep("job"); }} className="agent-button agent-button-primary">Check my own fit</button>
              ) : <div className="space-y-3">
                <p className="text-xs text-zinc-400 max-w-xs mx-auto leading-relaxed">
                  Continue in this tab within 30 minutes to see this short summary on your dashboard. Your CV and advert text aren’t carried over. Add them again if you want a full analysis.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={() => {
                      setStep("job"); setResult(null); setJobText(""); setCvText("");
                      try { sessionStorage.removeItem(FIT_PREVIEW_KEY); } catch {}
                    }}
                    className="agent-button py-2.5 text-xs font-medium"
                  >
                    Check another role
                  </button>
                  <Show when="signed-out"><Link
                    href="/sign-up"
                    onClick={() => posthog?.capture("fit_preview_signup_clicked")}
                    className="agent-button-primary py-2.5 text-xs font-bold group press-scale"
                  >
                    Continue with a free account
                    <svg className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                    </svg>
                  </Link></Show>
                  <Show when="signed-in"><Link href="/dashboard" className="agent-button-primary py-2.5 text-xs font-bold">Open my dashboard</Link></Show>
                </div>
                <a
                  href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                    "Check how your CV fits a job advert. Free, no account needed: https://careeros.live/cv-fit-check?utm_source=whatsapp&utm_medium=share#fit-check",
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => posthog?.capture("fit_preview_shared", { channel: "whatsapp" })}
                  className="inline-flex items-center gap-1.5 mono text-[11px] text-green-400/80 hover:text-green-300 transition-colors"
                >
                  <svg className="h-3.5 w-3.5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
                  </svg>
                  Share the free tool on WhatsApp
                </a>
              </div>}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
