"use client";

import { useState } from "react";
import Link from "next/link";
import { compareCvCoverage } from "@/lib/fit-journey";

type Version = { id: string; label: string; skills: string[] };

export default function CvFitComparison({ advert }: { advert: string }) {
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const baseline = versions?.find((version) => version.id === first);
  const candidate = versions?.find((version) => version.id === second);
  const result = baseline && candidate && first !== second
    ? compareCvCoverage(advert, baseline.skills, candidate.skills)
    : null;

  async function loadVersions() {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/user/resume-fit-versions", { cache: "no-store" });
      if (!res.ok) throw new Error("Could not load CV versions.");
      const { versions } = await res.json() as { versions: Version[] };
      setVersions(versions);
      setFirst(versions[0]?.id || "");
      setSecond(versions[1]?.id || "");
    } catch {
      setError("Couldn’t load your CV versions. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="agent-card p-5 space-y-3">
      <h2 className="text-sm font-semibold text-white">Compare CV versions against this job</h2>
      <p className="text-xs text-zinc-400">See which skills from this advert each CV shows. This isn’t a hiring prediction or an AI fit score, and it uses no credit.</p>
      {!versions && (
        <button type="button" onClick={() => void loadVersions()} disabled={loading} className="agent-button text-sm py-2">
          {loading ? "Loading versions…" : "Compare my CVs"}
        </button>
      )}
      {error && <p role="alert" className="text-sm text-amber-300">{error}</p>}
      {versions && versions.length < 2 && <p className="text-sm text-zinc-300">You need two saved versions to compare. <Link href="/resumes" className="text-cyan-300 underline">Manage your CVs</Link>.</p>}
      {versions && versions.length >= 2 && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            {([{ label: "Baseline CV", value: first, set: setFirst }, { label: "Comparison CV", value: second, set: setSecond }]).map((item) => (
              <label key={item.label} className="min-w-0 text-xs text-zinc-300">
                {item.label}
                <select value={item.value} onChange={(event) => item.set(event.target.value)} className="agent-input mt-1 w-full">
                  {versions.map((v, index) => <option key={v.id} value={v.id}>{index + 1}. {v.label}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div aria-live="polite">
            {first === second ? <p className="text-sm text-zinc-400">Select two different versions.</p> : null}
            {result?.total === 0 && <p className="text-sm text-zinc-400">Not enough recognizable skills in this advert to compare.</p>}
            {result && result.total > 0 && (
              <>
                <p className="text-sm text-zinc-300">Baseline: {result.firstCount}/{result.total} · Comparison: {result.secondCount}/{result.total} detected skills</p>
                <ul className="mt-2 space-y-1">
                  {result.signals.map((row) => (
                    <li key={row.skill} className="text-xs text-zinc-400">
                      <span className="text-zinc-200">{row.skill}</span>: {row.first && row.second ? "both CVs" : row.first ? "baseline only" : row.second ? "comparison only" : "not detected in either"}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
