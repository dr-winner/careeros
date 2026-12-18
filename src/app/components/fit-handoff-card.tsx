"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { suggestAlertFromAdvert } from "@/lib/fit-alert-suggestion";

type FitHandoffCardProps = {
  cvText: string;
  jobText: string;
  fitScore: number | null;
  needsOnboarding: boolean;
  onCvSaved: () => void;
  onAlertSaved: () => void;
  onDismiss: () => void;
};

type WorkMode = "" | "Remote" | "Hybrid" | "On-site";

export default function FitHandoffCard({
  cvText,
  jobText,
  fitScore,
  needsOnboarding,
  onCvSaved,
  onAlertSaved,
  onDismiss,
}: FitHandoffCardProps) {
  const suggestion = useMemo(() => (jobText ? suggestAlertFromAdvert(jobText) : null), [jobText]);
  const [hadCv] = useState(Boolean(cvText));
  const [hadJob] = useState(Boolean(jobText));
  const [cvDraft, setCvDraft] = useState(cvText);
  const [role, setRole] = useState(suggestion?.searchQuery ?? "");
  const [location, setLocation] = useState(suggestion?.location ?? "");
  const [workMode, setWorkMode] = useState<WorkMode>(suggestion?.workMode || "");
  const [cvSaved, setCvSaved] = useState(!cvText);
  const [alertSaved, setAlertSaved] = useState(!jobText);
  const [cvSaving, setCvSaving] = useState(false);
  const [alertSaving, setAlertSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const saveCv = async () => {
    if (cvSaving || cvSaved) return;
    const text = cvDraft.trim();
    if (text.length < 150) {
      setError("Paste more of the CV before saving it — at least your skills and recent experience.");
      return;
    }
    setCvSaving(true);
    setError("");
    try {
      const response = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, name: "Fit check CV" }),
      });
      if (response.status === 409 || response.ok) {
        setCvDraft("");
        setCvSaved(true);
        setMessage(response.status === 409 ? "That CV is already on your account." : "CV saved on your account.");
        onCvSaved();
        return;
      }
      if (response.status === 401) {
        setError("Your account is still opening. Try saving the CV again in a moment.");
        return;
      }
      if (response.status === 429) {
        setError("Too many saves right now. Wait a moment and try again.");
        return;
      }
      setError(response.status === 400
        ? "That text could not be saved as a CV. Add a bit more of your experience and try again."
        : "Could not save the CV. Your text is still in this tab.");
    } catch {
      setError("Could not save the CV. Your text is still in this tab.");
    } finally {
      setCvSaving(false);
    }
  };

  const saveAlert = async () => {
    if (alertSaving || alertSaved) return;
    const title = role.trim().slice(0, 120);
    if (title.length < 2) {
      setError("Enter a short role title. Alerts match job titles, not the full advert.");
      return;
    }
    setAlertSaving(true);
    setError("");
    try {
      const response = await fetch("/api/searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: title,
          searchQuery: title.slice(0, 200),
          location: location.trim().slice(0, 100) || null,
          workMode: workMode || null,
          alertEnabled: true,
          alertFrequency: "daily",
        }),
      });
      if (!response.ok) {
        setError(response.status === 401
          ? "Your account is still opening. Try saving the alert again in a moment."
          : "Could not save the alert. The advert is still in this tab.");
        return;
      }
      setAlertSaved(true);
      setMessage("Job alert saved. Later alerts can score new matches against your saved CV.");
      onAlertSaved();
    } catch {
      setError("Could not save the alert. The advert is still in this tab.");
    } finally {
      setAlertSaving(false);
    }
  };

  const finished = cvSaved && alertSaved;

  return (
    <section className="animate-fade-up rounded-2xl border border-cyan-500/25 bg-gradient-to-br from-cyan-500/[0.08] to-purple-500/[0.05] p-5 space-y-5" aria-labelledby="fit-handoff-heading">
      <div>
        <p className="mono text-xs text-cyan-400 uppercase tracking-widest mb-1">
          {fitScore === null ? "Your fit check is still in this tab" : `Your fit check: ${fitScore}% estimated fit`}
        </p>
        <h2 id="fit-handoff-heading" className="text-lg font-bold text-white">Save the CV and alert from this check</h2>
        <p className="text-sm text-zinc-300 mt-1 max-w-2xl">
          These words stay in this browser tab only. They are removed when you save, choose not now, close the tab, or after 30 minutes. The alert stores the short role title, not the full advert.
        </p>
      </div>

      {hadCv && (
        <div className="space-y-2">
          {cvSaved ? (
            <p className="text-sm text-zinc-300">CV saved. It is no longer kept in this tab.</p>
          ) : (
            <>
              <label htmlFor="fit-handoff-cv" className="block text-sm font-medium text-white">CV from your fit check</label>
              <textarea
                id="fit-handoff-cv"
                value={cvDraft}
                maxLength={15000}
                rows={6}
                onChange={(event) => {
                  setCvDraft(event.target.value);
                  if (error) setError("");
                }}
                className="w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm text-white placeholder:text-zinc-500"
              />
              <button type="button" onClick={() => void saveCv()} disabled={cvSaving} className="agent-button-primary px-4 py-2 text-sm font-bold press-scale">
                {cvSaving ? "Saving CV…" : "Save this CV"}
              </button>
            </>
          )}
        </div>
      )}

      {hadJob && (
        <div className="space-y-3">
          <div className="space-y-2">
            {alertSaved ? (
              <p className="text-sm text-zinc-300">Alert saved. The advert text is no longer kept in this tab.</p>
            ) : (
              <>
                <label htmlFor="fit-handoff-advert" className="block text-sm font-medium text-white">Advert from your fit check</label>
                <textarea id="fit-handoff-advert" value={jobText} readOnly rows={4} className="w-full resize-y rounded-xl border border-white/10 bg-black/30 px-3 py-3 text-sm text-zinc-300" />
              </>
            )}
          </div>
          {!alertSaved && (
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-1 space-y-1">
                <label htmlFor="fit-handoff-role" className="block text-sm text-zinc-300">Role title for the alert</label>
                <input
                  id="fit-handoff-role"
                  value={role}
                  maxLength={120}
                  onChange={(event) => {
                    setRole(event.target.value);
                    if (error) setError("");
                  }}
                  placeholder="Data Analyst"
                  className="agent-input w-full text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="fit-handoff-location" className="block text-sm text-zinc-300">Location</label>
                <input
                  id="fit-handoff-location"
                  value={location}
                  maxLength={100}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="Optional"
                  className="agent-input w-full text-sm"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="fit-handoff-mode" className="block text-sm text-zinc-300">Work mode</label>
                <select
                  id="fit-handoff-mode"
                  value={workMode}
                  onChange={(event) => setWorkMode(event.target.value as WorkMode)}
                  className="agent-input w-full text-sm"
                >
                  <option value="">Any</option>
                  <option value="Remote">Remote</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="On-site">On-site</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <p className="text-xs text-zinc-400 mb-2">Alerts match job titles that contain these words. Shorten the title if it is too specific.</p>
                <button type="button" onClick={() => void saveAlert()} disabled={alertSaving} className="agent-button px-4 py-2 text-sm font-bold">
                  {alertSaving ? "Saving alert…" : "Save this job alert"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {message && <p role="status" className="text-sm text-cyan-200">{message}</p>}
      {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}

      <div className="flex flex-wrap items-center gap-3">
        {finished && needsOnboarding && (
          <Link href="/guided-onboarding" className="agent-button-primary px-4 py-2 text-sm font-bold">Set up the rest of my profile</Link>
        )}
        {finished && !needsOnboarding && (
          <Link href="/alerts" className="text-sm text-cyan-200 underline">Review alerts</Link>
        )}
        <button type="button" onClick={onDismiss} className="text-sm text-zinc-300 underline">
          {finished ? "Hide this" : "Not now"}
        </button>
      </div>
    </section>
  );
}
