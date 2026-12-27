import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sign in | CareerOS",
  description:
    "Sign in to your CareerOS workspace for saved CVs, scored job alerts, application packs you review, and follow-up reminders.",
};

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return children;
}
