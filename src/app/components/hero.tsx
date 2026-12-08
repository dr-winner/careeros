"use client";

import Link from "next/link";
import { usePostHog } from "posthog-js/react";

export default function Hero() {
  const posthog = usePostHog();

  return (
    <section className="relative isolate overflow-hidden px-5 pb-16 pt-28 sm:px-8 sm:pb-20 sm:pt-36">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 grid-pattern opacity-50" />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-0 -z-10 h-72 w-[min(100vw,50rem)] -translate-x-1/2 rounded-full bg-purple-500/15 blur-[115px]" />
      <div className="mx-auto max-w-5xl text-center">
        <p className="mx-auto mb-6 inline-flex rounded-full border border-cyan-400/20 bg-cyan-400/5 px-4 py-2 text-sm font-medium text-cyan-200">
          For job seekers in Ghana and beyond
        </p>
        <h1 className="font-display text-balance text-5xl font-bold tracking-tight sm:text-6xl lg:text-7xl">
          <span className="text-white">Know your fit</span>{" "}
          <span className="gradient-text">before you apply.</span>
        </h1>
        <p className="mx-auto mt-6 max-w-xl text-pretty text-base leading-relaxed text-zinc-300 sm:text-lg">
          Paste a job advert and your CV. See what matches, what the advert asks for that your CV doesn’t show, and one thing to improve before you apply.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <a href="#fit-check" onClick={() => posthog?.capture("fit_cta_clicked", { placement: "hero" })} className="agent-button agent-button-primary press-scale">
            Check my fit
            <span aria-hidden="true">↓</span>
          </a>
          <Link href="/cv-fit-check#fit-example" className="agent-button press-scale">
            See a worked example
          </Link>
        </div>
        <p className="mt-4 text-sm text-zinc-400">Free · No account or file upload needed</p>
      </div>
    </section>
  );
}
