import type { Metadata } from "next";

const title = "CareerOS for Employers | Check a CV Against Your Job Advert";
const description =
  "Post a job advert. Seekers paste their CV and see what matches before they apply. The fit check is free and needs no account.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/employers" },
  openGraph: {
    title,
    description,
    url: "/employers",
    siteName: "CareerOS",
    locale: "en_GH",
    type: "website",
    images: [
      {
        url: "/opengraph-image",
        width: 1200,
        height: 630,
        alt: "CareerOS — Check your CV against a job advert. Free, no account needed.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
};

export default function EmployersLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
