import type { Metadata } from "next";
import Link from "next/link";
import Nav from "../components/nav";
import LeadMagnet from "../components/lead-magnet";

export const metadata: Metadata = {
  title: "Free CV Fit Checker for Job Adverts | CareerOS",
  description: "Compare your CV with any Ghana or remote job advert. See what matches and one practical edit to make before you apply. No account needed.",
  alternates: { canonical: "/cv-fit-check" },
  openGraph: {
    title: "Free CV Fit Checker | CareerOS",
    description: "Paste a job advert and your CV. See what matches before you apply.",
    url: "/cv-fit-check",
  },
};

export default function CVFitCheck() {
  return (
    <div className="min-h-screen bg-[#0a0a0f]">
      <Nav />
      <main>
        <header className="mx-auto max-w-3xl px-5 pb-8 pt-28 text-center sm:pt-32">
          <p className="mb-4 text-sm font-medium text-cyan-200">Free tool · No account needed</p>
          <h1 className="font-display text-balance text-4xl font-bold text-white sm:text-5xl">Compare your CV with a job advert</h1>
          <p className="mx-auto mt-4 max-w-xl text-pretty leading-relaxed text-zinc-300">
            Use an advert from any job board, employer site, or group chat. CareerOS gives you a fit estimate, evidence of what matches, and a practical next step. It does not predict hiring outcomes.
          </p>
        </header>
        <LeadMagnet />
        <section id="fit-example" aria-labelledby="fit-example-heading" className="mx-auto max-w-4xl scroll-mt-24 px-5 pb-20">
          <p className="mb-2 text-sm font-medium text-cyan-200">Worked example · Fictional advert and CV</p>
          <h2 id="fit-example-heading" className="font-display text-3xl font-bold text-white">Data Analyst in Accra</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <article className="rounded-xl border border-white/10 p-5">
              <h3 className="font-semibold text-white">What the job asks for</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-300">Build weekly reporting dashboards. Use Excel and SQL to analyse sales data, then present results in Power BI to the operations team.</p>
            </article>
            <article className="rounded-xl border border-white/10 p-5">
              <h3 className="font-semibold text-white">What the CV actually shows</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-300">The candidate cleaned weekly sales data, pulled records with SQL, and built Excel reports. The CV does not mention building a Power BI dashboard.</p>
            </article>
          </div>
          <p className="mt-5 leading-relaxed text-zinc-300"><strong className="text-white">What to do:</strong> If you’ve used Power BI, add the dashboard you built, what it tracked, and who used it. If you haven’t, don’t add the skill just to improve a score.</p>
          <a href="#fit-check" className="agent-button agent-button-primary mt-6">Check my own fit</a>
        </section>
      </main>
      <footer className="border-t border-white/10 p-6 text-center text-sm text-zinc-400"><Link href="/">CareerOS home</Link>{" · "}<Link href="/privacy">Privacy</Link></footer>
    </div>
  );
}
