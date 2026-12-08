import type { Metadata } from "next";
import "./globals.css";
import Nav from "./components/nav";
import Hero from "./components/hero";
import HowItWorks from "./components/how-it-works";
import LeadMagnet from "./components/lead-magnet";
import PricingSection from "./components/pricing-section";
import CTA from "./components/cta";
import Logo from "./components/logo";
import SocialLinks from "./components/social-links";
import AuthCheck from "./components/auth-check";

export const metadata: Metadata = {
  title: "CareerOS | Check Your CV Against a Job Advert",
  alternates: { canonical: "/" },
  description:
    "Paste a job advert and your CV to see what matches and what to improve. Free to try without an account. Built for job seekers in Ghana and beyond.",
  keywords: ["career", "job search", "AI", "CV", "interview prep", "job fit", "Africa"],
  authors: [{ name: "CareerOS" }],
  openGraph: {
    title: "CareerOS | Check Your CV Against a Job Advert",
    description: "See what matches and one thing to improve before applying. Free to try, no account required.",
    url: "https://careeros.live",
    siteName: "CareerOS",
    locale: "en_GH",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "CareerOS | Check Your CV Against a Job Advert",
    description: "Stop applying blind. Know your fit before you apply.",
  },
};

export default function Home() {
  return (
    <div className="min-h-screen bg-[#0a0a0f]">
      <Nav />

      <AuthCheck>
        <main>
          {/* One idea per beat: promise → try it → how → why → price → go */}
          <Hero />
          <LeadMagnet />
          <HowItWorks />
          <PricingSection />
          <CTA />
        </main>
      </AuthCheck>

      {/* Noise overlay */}
      <div className="noise-overlay" />

      <footer className="relative border-t border-white/5 py-16">
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a0a0f] via-transparent to-transparent" />

        <div className="relative mx-auto max-w-5xl px-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-8">
            <div className="flex items-center gap-3">
              <Logo size="md" variant="full" />
            </div>

            <SocialLinks className="text-zinc-500 hover:text-white" />

            <div className="flex flex-wrap justify-center items-center gap-4 mono text-xs text-zinc-400">
              <a href="/cv-fit-check" className="hover:text-white transition-colors">Free fit check</a>
              <a href="/about" className="hover:text-zinc-400 transition-colors">About</a>
              <a href="/privacy" className="hover:text-zinc-400 transition-colors">Privacy</a>
              <a href="/terms" className="hover:text-zinc-400 transition-colors">Terms</a>
              <a href="mailto:support@careeros.live" className="hover:text-zinc-400 transition-colors">Contact</a>
            </div>
          </div>

          <div className="mt-10 pt-8 border-t border-white/5 text-center">
            <p className="mono text-xs text-zinc-600">
              Built for African job seekers. Powered by AI.
            </p>
            <p className="mono text-xs text-zinc-700 mt-2">
              &copy; {new Date().getFullYear()} CareerOS. All rights reserved.
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
