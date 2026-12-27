import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Create a free account | CareerOS",
  description:
    "Save a fit check, watch jobs scored against your CV, review an application pack, and get follow-up reminders. The fit check itself stays free with no account.",
};

export default function SignUpLayout({ children }: { children: React.ReactNode }) {
  return children;
}
