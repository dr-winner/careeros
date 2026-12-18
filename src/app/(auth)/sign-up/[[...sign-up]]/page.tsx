"use client";

import { useEffect, useState } from "react";
import { SignUp } from "@clerk/nextjs";
import { hasFitHandoff, signUpRedirect } from "@/lib/fit-handoff";

export default function Page() {
  const [redirect, setRedirect] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      let next: ReturnType<typeof signUpRedirect> = "/guided-onboarding";
      try {
        next = signUpRedirect(hasFitHandoff(sessionStorage));
      } catch { /* storage may be disabled */ }
      setRedirect(next);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950">
      {redirect ? <SignUp forceRedirectUrl={redirect} /> : <p className="text-sm text-zinc-400">Loading sign up…</p>}
    </div>
  );
}
