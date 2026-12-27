import type { Metadata } from "next";
import "./globals.css";
import Nav from "./components/nav";
import Hero from "./components/hero";
import HowItWorks from "./components/how-it-works";
import AccountPath from "./components/account-path";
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
        "Paste a job advert and your CV to see what matches and what to improve. Free to try without an account. A free account can then watch jobs, score them against a saved CV, prepare a pack to review, and remind you to follow up.",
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
  title: "CareerOS | Free fit check, then a career agent",
  alternates: { canonical: "/" },
  description:
    "Paste a job advert and your CV to see what matches and what to improve. Free to try without an account. A free account can then watch jobs, score them against a saved CV, prepare a pack to review, and remind you to follow up.",
  keywords: ["career", "job search", "AI", "CV", "interview prep", "job fit", "Africa"],
  authors: [{ name: "CareerOS" }],
  openGraph: {
    title: "CareerOS | Free fit check, then a career agent",
    description: "See what matches and one thing to improve before applying. Free to try, no account required. A free account can keep going after the report.",
    url: "https://careeros.live",
    siteName: "CareerOS",
    locale: "en_GH",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "CareerOS | Free fit check, then a career agent",
    description: "Know your fit before you apply. Then keep going with a free account.",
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
          <AccountPath />
        </main>
      </AuthCheck>
      <PublicFooter />
    </div>
  );
}
