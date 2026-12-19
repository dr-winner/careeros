"use client";

import { useEffect, useState } from "react";
import { SignUp } from "@clerk/nextjs";
import FitAuthBanner from "@/app/components/fit-auth-banner";
import { fitAuthBannerState, signUpRedirect, type FitAuthBannerState } from "@/lib/fit-handoff";

export default function Page() {
  const [redirect, setRedirect] = useState<string | null>(null);
  const [banner, setBanner] = useState<FitAuthBannerState | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      let nextBanner: FitAuthBannerState | null = null;
      try {
        nextBanner = fitAuthBannerState(sessionStorage);
      } catch { /* storage may be disabled */ }
      setBanner(nextBanner);
      setRedirect(signUpRedirect(nextBanner !== null));
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10">
      <div className="flex w-full max-w-md flex-col items-stretch gap-4">
        {banner && <FitAuthBanner state={banner} />}
        {redirect ? <SignUp forceRedirectUrl={redirect} /> : <p className="text-center text-sm text-zinc-400">Loading sign up…</p>}
      </div>
    </div>
  );
}
