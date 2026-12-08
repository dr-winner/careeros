"use client";

import { useUser, UserButton } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Logo from "./logo";
import styles from "./public-ui.module.css";

export default function Nav() {
  const { isSignedIn } = useUser();
  const onChecker = usePathname() === "/cv-fit-check";
  return (
    <header className={styles.nav}>
      <a href="#main-content" className={styles.skip}>Skip to content</a>
      <nav className={`${styles.wrap} ${styles.navInner}`} aria-label="Main navigation">
        <Link href="/" className={styles.wordmark} aria-label="CareerOS home">
          <Logo size="md" variant="full" />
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
