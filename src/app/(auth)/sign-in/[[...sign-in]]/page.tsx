"use client";

import { useEffect, useState } from "react";
import { SignIn } from "@clerk/nextjs";
import FitAuthBanner from "@/app/components/fit-auth-banner";
import { fitAuthBannerState, signInRedirect, type FitAuthBannerState } from "@/lib/fit-handoff";

export default function Page() {
  const [redirect, setRedirect] = useState<string | false | null>(null);
  const [banner, setBanner] = useState<FitAuthBannerState | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      let nextBanner: FitAuthBannerState | null = null;
      try {
        nextBanner = fitAuthBannerState(sessionStorage);
      } catch { /* storage may be disabled */ }
      setBanner(nextBanner);
      setRedirect(signInRedirect(nextBanner !== null) ?? false);
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="flex w-full max-w-md flex-col items-stretch gap-4">
        {banner && <FitAuthBanner state={banner} />}
        {redirect === null ? (
          <p className="text-center text-sm text-zinc-400">Loading sign in…</p>
        ) : redirect ? (
          <SignIn forceRedirectUrl={redirect} />
        ) : (
          <SignIn />
        )}
      </div>
    </div>
  );
}
