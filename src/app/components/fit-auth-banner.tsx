"use client";

import { fitAuthBannerCopy, type FitAuthBannerState } from "@/lib/fit-handoff";

export default function FitAuthBanner({ state }: { state: FitAuthBannerState }) {
  const copy = fitAuthBannerCopy(state);
  return (
    <aside
      className="w-full rounded-2xl border border-cyan-500/25 bg-cyan-500/[0.08] px-4 py-3 text-left"
      aria-labelledby="fit-auth-banner-heading"
    >
      <p id="fit-auth-banner-heading" className="text-sm font-semibold text-white">
        {copy.heading}
      </p>
      <p className="mt-1 text-sm leading-relaxed text-zinc-300">{copy.body}</p>
      <p className="mt-2 text-xs leading-relaxed text-zinc-400">{copy.privacy}</p>
    </aside>
  );
}
