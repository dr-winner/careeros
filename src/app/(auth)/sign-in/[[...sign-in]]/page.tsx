"use client";

import { useEffect, useState } from "react";
import { SignIn } from "@clerk/nextjs";
import { hasFitHandoff, signInRedirect } from "@/lib/fit-handoff";

export default function Page() {
  const [redirect, setRedirect] = useState<string | false | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      let next: string | undefined;
      try {
        next = signInRedirect(hasFitHandoff(sessionStorage));
      } catch { /* storage may be disabled */ }
      setRedirect(next ?? false);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950">
      {redirect === null ? (
        <p className="text-sm text-zinc-400">Loading sign in…</p>
      ) : redirect ? (
        <SignIn forceRedirectUrl={redirect} />
      ) : (
        <SignIn />
      )}
    </div>
  );
}
