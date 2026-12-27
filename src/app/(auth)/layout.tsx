import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "CareerOS account",
  description:
    "Create a free CareerOS account to save a fit check, watch jobs scored against your CV, review an application pack, and get follow-up reminders.",
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
