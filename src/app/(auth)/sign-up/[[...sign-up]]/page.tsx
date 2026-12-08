import { SignUp } from "@clerk/nextjs";

export default function Page() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950">
      {/* Dashboard surfaces a recent fit result before suggesting onboarding. */}
      <SignUp forceRedirectUrl="/dashboard" />
    </div>
  );
}
