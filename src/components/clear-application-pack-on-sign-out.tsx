"use client";

import { useAuth } from "@clerk/nextjs";
import { useEffect } from "react";
import { clearAllApplicationPackSessions } from "@/lib/application-pack-session";

/** Drop tab-local application packs once Clerk reports this tab signed out. */
export default function ClearApplicationPackOnSignOut() {
  const { isLoaded, userId } = useAuth();

  useEffect(() => {
    if (!isLoaded || userId) return;
    try {
      clearAllApplicationPackSessions(sessionStorage);
    } catch {
      // Storage can be disabled. Any copy is still only in this tab.
    }
  }, [isLoaded, userId]);

  return null;
}
