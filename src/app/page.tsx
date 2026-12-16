import type { Metadata } from "next";
import "./globals.css";
import Nav from "./components/nav";
import Hero from "./components/hero";
import HowItWorks from "./components/how-it-works";
import LeadMagnet from "./components/lead-magnet";
import AuthCheck from "./components/auth-check";
import PublicFooter from "./components/public-footer";
import styles from "./components/public-ui.module.css";

const structuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebApplication",
      name: "CareerOS",
      url: "https://careeros.live",
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description:
        "Paste a job advert and your CV to see what matches and what to improve. Free to try without an account. Built for job seekers in Ghana and beyond.",
      isAccessibleForFree: true,
      offers: {
        "@type": "Offer",
        price: "0",
        priceCurrency: "GHS",
      },
    },
    {
      "@type": "Organization",
      name: "CareerOS",
      url: "https://careeros.live",
    },
  ],
};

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
    <div className={styles.site}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <Nav />
      <AuthCheck>
        <main id="main-content">
          <Hero />
          <LeadMagnet />
          <HowItWorks />
        </main>
      </AuthCheck>
      <PublicFooter />
    </div>
  );
}
