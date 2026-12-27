"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SignIn } from "@clerk/nextjs";
import FitAuthBanner from "@/app/components/fit-auth-banner";
import Nav from "@/app/components/nav";
import PublicFooter from "@/app/components/public-footer";
import { ACCOUNT_PATH_STEPS } from "@/lib/account-path";
import { fitAuthBannerState, signInRedirect, type FitAuthBannerState } from "@/lib/fit-handoff";
import styles from "@/app/components/public-ui.module.css";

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
    <div className={styles.site}>
      <Nav />
      <main id="main-content" className={styles.authMain}>
        <div className={`${styles.wrap} ${styles.authLayout}`}>
          <div className={styles.authCopy}>
            <p className={styles.eyebrow}>Your workspace</p>
            <h1 className={styles.pageTitle}>Sign in to keep the search moving.</h1>
            <p className={styles.summary}>
              Your account holds the saved CV, job alerts, application packs you review, and follow-up reminders.
            </p>
            <ol className={styles.authSteps}>
              {ACCOUNT_PATH_STEPS.map((step) => (
                <li key={step.title}>
                  <strong>{step.title}.</strong> {step.body}
                </li>
              ))}
            </ol>
            <p className={styles.note}>
              New here? <Link href="/cv-fit-check" className={styles.inlineLink}>Run a free fit check</Link> or <Link href="/sign-up" className={styles.inlineLink}>create a free account</Link>.
            </p>
          </div>
          <div className={styles.authPanel}>
            {banner && <FitAuthBanner state={banner} />}
            {redirect === null ? (
              <p className={styles.note}>Loading sign in…</p>
            ) : redirect ? (
              <SignIn forceRedirectUrl={redirect} />
            ) : (
              <SignIn />
            )}
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
