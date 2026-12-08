"use client";

import { SignInButton, Show, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "./logo";

export default function Nav() {
  const fitLink = usePathname() === "/cv-fit-check" ? "#fit-check" : "/#fit-check";
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 glass-dark">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Logo size="md" variant="full" />
        </Link>

        <div className="hidden md:flex items-center gap-1">
          <Link href="/cv-fit-check" className="rounded-lg px-4 py-2 text-sm font-medium text-zinc-300 hover:text-white hover:bg-white/5">
            Free CV fit check
          </Link>
          <Link
            href="/employers"
            className="rounded-lg px-4 py-2 text-sm font-medium text-cyan-400/70 transition-colors hover:text-cyan-300 hover:bg-cyan-500/5"
          >
            For Employers
          </Link>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button className="rounded-lg px-2 sm:px-4 py-2 text-sm font-medium text-zinc-400 transition-colors hover:text-white hover:bg-white/5">
                Sign in
              </button>
            </SignInButton>
            <Link href={fitLink} className="agent-button agent-button-primary !px-3 !py-2.5 !text-sm">
              Check my fit
            </Link>
          </Show>
          <Show when="signed-in">
            <Link href="/dashboard" className="px-2 text-sm text-zinc-300 hover:text-white">Dashboard</Link>
            <UserButton />
          </Show>
        </div>
      </div>
    </nav>
  );
}
