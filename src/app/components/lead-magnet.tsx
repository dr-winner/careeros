"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { clearLegacyFitPreview, FIT_PREVIEW_KEY, saveFitPreview } from "@/lib/fit-journey";
import { clearFitHandoff, saveFitHandoff } from "@/lib/fit-handoff";
import { copyTextToClipboard } from "@/lib/clipboard";
import { fitReportCopyLabel, fitReportCopyText, shouldShowFitGap } from "@/lib/fit-preview-view";
import Link from "next/link";
import { useAuth } from "@clerk/nextjs";
import { usePostHog } from "posthog-js/react";
import styles from "./public-ui.module.css";

interface PreviewResult {
  fitScore: number;
  verdict: string;
  matchedSkills: string[];
  missingCount: number;
  teaser: string;
  edit?: { target: string; rewrite: string } | null;
  suggestion?: string | null;
}

const EXAMPLE_RESULT: PreviewResult = {
  fitScore: 75,
  verdict: "Good Fit",
  matchedSkills: ["Excel", "SQL", "Weekly reporting"],
  missingCount: 1,
  teaser: "Your biggest gap is Power BI. The CV shows spreadsheet reports and SQL queries, but not a Power BI dashboard.",
  edit: {
    target: "the weekly sales reporting bullet",
    rewrite: "Created weekly sales reports in Excel from SQL queries and helped the operations team identify stock gaps across retail sites.",
  },
};

export default function LeadMagnet() {
  const posthog = usePostHog();
  const { isLoaded: authLoaded, isSignedIn } = useAuth();
  const [step, setStep] = useState<"job" | "cv" | "result">("job");
  const [jobText, setJobText] = useState("");
  const [cvText, setCvText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PreviewResult | null>(null);
  const [isExample, setIsExample] = useState(false);
  const [carryNote, setCarryNote] = useState("");
  const [carryHref, setCarryHref] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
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

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const runPreview = async () => {
    if (cvText.trim().length < 150) {
      setError("Paste more of your CV — at least your skills and recent experience.");
      return;
    }
    if (loading) return;
    setError("");
    setCarryNote("");
    try { clearFitHandoff(sessionStorage); } catch { /* storage may be disabled */ }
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
      setCopyState("idle");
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

  const startOver = () => {
    setStep("job");
    setResult(null);
    setError("");
    setCarryNote("");
    setCopyState("idle");
    try { clearFitHandoff(sessionStorage); } catch { /* storage can be disabled */ }
    if (isExample) {
      setIsExample(false);
      return;
    }
    setJobText("");
    setCvText("");
    try { sessionStorage.removeItem(FIT_PREVIEW_KEY); } catch { /* storage can be disabled */ }
  };

  const rememberForAccount = (destination: "sign-up" | "sign-in" | "dashboard") =>
    (event: MouseEvent<HTMLAnchorElement>) => {
      let kept = false;
      try { kept = saveFitHandoff(sessionStorage, cvText, jobText); } catch { kept = false; }
      if (destination === "sign-up") posthog?.capture("fit_preview_signup_clicked");
      if (destination === "sign-in") posthog?.capture("fit_preview_signin_clicked");
      if (kept) return;
      event.preventDefault();
      setCarryHref(destination === "dashboard" ? "/dashboard" : destination === "sign-in" ? "/sign-in" : "/sign-up");
      setCarryNote("This browser couldn’t keep the text. You can still continue, and paste it again after sign-in.");
    };

  const abandonHandoff = () => {
    try { clearFitHandoff(sessionStorage); } catch { /* storage may be disabled */ }
  };

  return (
    <section id="fit-check" className={styles.checkSection} aria-labelledby="fit-check-heading">
      <div className={styles.wrap}>
        <header className={styles.checkHeader}>
          <div>
            <p className={styles.eyebrow}>The fit checker / Free to use</p>
            <h2 id="fit-check-heading" className={styles.title}>Put your CV to the test.</h2>
          </div>
          <p className={styles.summary}>Two short steps. See what fits and what needs more evidence. No account or file upload needed.</p>
        </header>
        <div className={styles.desk}>
          <div className={styles.rail}>
            <p className={styles.railLabel}>Your fit check</p>
            <ol className={styles.railList} aria-label="Fit check progress">
              {(["job", "cv", "result"] as const).map((id,index) => (
                <li key={id} aria-current={step === id ? "step" : undefined}>
                  <span className={styles.stepDot} aria-hidden="true">{index+1}</span>
                  {["Job advert", "Your CV", "Fit report"][index]}
                </li>
              ))}
            </ol>
          </div>
          <div className={styles.workspace}>
            {step === "job" && (
              <form className={styles.field} onSubmit={(event) => {
                event.preventDefault();
                if (jobText.trim().length < 100) {
                  setError("Paste the full job advert — at least a few sentences.");
                  return;
                }
                setError("");
                posthog?.capture("fit_job_step_completed");
                setStep("cv");
              }}>
                <label htmlFor="fit-job-input" className={styles.fieldTitle}>Job advert</label>
                <p id="fit-job-help" className={styles.fieldIntro}>Include the responsibilities and must-have skills, not just the title.</p>
                <textarea id="fit-job-input" maxLength={8000} value={jobText} aria-invalid={Boolean(error)} aria-describedby={error ? "fit-job-help fit-error" : "fit-job-help"}
                  ref={(element) => { focusTarget.current = element; }}
                  placeholder="Paste the role and requirements here…"
                  onFocus={() => {
                    if (!startedInput.current) {
                      startedInput.current = true;
                      posthog?.capture("fit_input_focused");
                    }
                  }}
                  onChange={(event) => { setJobText(event.target.value); if (error) setError(""); abandonHandoff(); }} />
                {error && <p id="fit-error" role="alert" className={styles.fieldError}>{error}</p>}
                <div className={styles.actions}>
                  <button type="submit" className={styles.button}>Next: Add your CV <span aria-hidden="true">→</span></button>
                  <button type="button" className={styles.secondary} onClick={() => {
                    setError("");
                    setIsExample(true);
                    setResult(EXAMPLE_RESULT);
                    setCopyState("idle");
                    setStep("result");
                    posthog?.capture("fit_example_opened");
                    abandonHandoff();
                  }}>Try a sample result</button>
                </div>
              </form>
            )}

            {step === "cv" && (
              <form className={styles.field} aria-busy={loading} onSubmit={(event) => { event.preventDefault(); void runPreview(); }}>
                <label htmlFor="fit-cv-input" className={styles.fieldTitle}>CV text</label>
                <p className={styles.fieldIntro}>Paste enough of your experience and skills to compare with the advert.</p>
                <textarea id="fit-cv-input" maxLength={15000} value={cvText} disabled={loading} aria-invalid={Boolean(error)}
                  aria-describedby={error ? "fit-privacy fit-error" : "fit-privacy"}
                  ref={(element) => { focusTarget.current = element; }}
                  placeholder="Paste your CV text here…"
                  onChange={(event) => { setCvText(event.target.value); if (error) setError(""); }} />
                <p id="fit-privacy" className={styles.fieldMeta}>You can omit names, contact details, and addresses. The text is sent for scoring. This tab keeps it only if you choose an account from the result. <Link href="/privacy" className={styles.inlineLink}>Privacy</Link></p>
                {error && <p id="fit-error" role="alert" className={styles.fieldError}>{error}</p>}
                <div className={styles.actions}>
                  <button type="button" className={styles.secondary} disabled={loading} onClick={() => { setStep("job"); setError(""); }}>← Back</button>
                  <button type="submit" className={styles.button} disabled={loading}>{loading ? "Checking your fit…" : "Score my fit"}</button>
                </div>
                {loading && <p className={styles.fieldMeta} role="status">Comparing the advert with your CV…</p>}
              </form>
            )}

            {step === "result" && result && (
              <div className={styles.result}>
                <div className={styles.resultHeader}>
                  <span className={styles.resultScore} role="img" aria-label={`${result.fitScore}% estimated fit`}>{result.fitScore}%</span>
                  <div>
                    <p className={styles.eyebrow}>{isExample ? "Fictional advert and CV · illustrative score" : "Fit report · estimate, not a hiring prediction"}</p>
                    <h3 tabIndex={-1} ref={(element) => { focusTarget.current = element; }} className={styles.resultTitle}>{isExample ? "Example: Data Analyst" : result.verdict}</h3>
                  </div>
                </div>
                {result.matchedSkills.length > 0 && (
                  <div><strong>Evidence of a match</strong><ul className={styles.chips}>{result.matchedSkills.map((skill, index) => <li key={`${index}-${skill}`}>{skill}</li>)}</ul></div>
                )}
                {shouldShowFitGap(result) && (
                  <div className={styles.evidence}>
                    {result.missingCount > 0 && (
                      <strong>{result.missingCount} requirement{result.missingCount !== 1 ? "s" : ""} not clearly evidenced</strong>
                    )}
                    {(result.teaser ?? "").trim() && <p>{result.teaser}</p>}
                    {result.edit?.target && result.edit.rewrite ? (
                      <p><strong>Next step:</strong> Change {result.edit.target}. {result.edit.rewrite}</p>
                    ) : result.suggestion?.trim() ? (
                      <p><strong>Next step:</strong> {result.suggestion}</p>
                    ) : null}
                  </div>
                )}
                <div className={styles.copyRow}>
                  <button
                    type="button"
                    className={styles.secondary}
                    onClick={() => {
                      void copyTextToClipboard(fitReportCopyText(result)).then((ok) => {
                        setCopyState(ok ? "copied" : "failed");
                      });
                    }}
                  >
                    {copyState === "copied" ? "Copied" : fitReportCopyLabel(result)}
                  </button>
                  <p className={styles.copyStatus} role="status" aria-live="polite">
                    {copyState === "copied"
                      ? "Copied to the clipboard."
                      : copyState === "failed"
                        ? "Could not copy. Select the text and copy it yourself."
                        : ""}
                  </p>
                </div>
                <div className={styles.actions}>
                  <button type="button" onClick={startOver} className={isExample ? styles.button : styles.secondary}>{isExample ? "Check my own fit" : "Check another role"}</button>
                  {!isExample && (authLoaded && isSignedIn ? (
                    <Link href="/dashboard" onClick={rememberForAccount("dashboard")} className={styles.button}>Save this check on my account</Link>
                  ) : (
                    <>
                      <Link href="/sign-up" onClick={rememberForAccount("sign-up")} className={styles.button}>Continue with a free account</Link>
                      <Link href="/sign-in" onClick={rememberForAccount("sign-in")} className={styles.secondary}>Sign in</Link>
                    </>
                  ))}
                </div>
                {carryNote && (
                  <p role="alert" className={styles.fieldError}>{carryNote} {carryHref && <Link href={carryHref} className={styles.inlineLink}>Continue without keeping the text</Link>}</p>
                )}
                {!isExample && (
                  <p className={styles.fieldMeta}>No account is required for this report. If you continue, this tab keeps the CV and advert until you save them or leave. If you do not continue, they are not kept. <a href={`https://api.whatsapp.com/send?text=${encodeURIComponent("Check how your CV fits a job advert. Free, no account needed: https://careeros.live/cv-fit-check?utm_source=whatsapp&utm_medium=share#fit-check")}`} target="_blank" rel="noopener noreferrer" className={styles.inlineLink} onClick={() => posthog?.capture("fit_preview_shared", { channel: "whatsapp" })}>Share the free tool on WhatsApp</a></p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
