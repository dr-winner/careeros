"use client";

import { useUser, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./public-ui.module.css";

export default function Nav() {
  const { isSignedIn } = useUser();
  const onChecker = usePathname() === "/cv-fit-check";
  return (
    <header className={styles.nav}>
      <a href="#main-content" className={styles.skip}>Skip to content</a>
      <nav className={`${styles.wrap} ${styles.navInner}`} aria-label="Main navigation">
        <Link href="/" className={styles.wordmark} aria-label="CareerOS home">
          <span className={styles.mark} aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M17.6 5.8A7.2 7.2 0 1 0 18 18" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round"/><path d="m9 12.3 2.6 2.7 6.1-6.1" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
          CareerOS
        </Link>
        <div className={styles.navLinks}>
          <Link href="/cv-fit-check" aria-current={onChecker ? "page" : undefined}>CV fit checker</Link>
          <Link href="/#how-it-works">How it works</Link>
          <Link href="/employers">For employers</Link>
        </div>
        <div className={styles.navActions}>
          <Link href={isSignedIn ? "/dashboard" : "/sign-in"} className={styles.plain}>{isSignedIn ? "Dashboard" : "Sign in"}</Link>
          <a href="#fit-check" className={`${styles.outline} ${styles.narrowBtn}`}>Check my fit</a>
          {isSignedIn && <UserButton />}
        </div>
      </nav>
    </header>
  );
}
