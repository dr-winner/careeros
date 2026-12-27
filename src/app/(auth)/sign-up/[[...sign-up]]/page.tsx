"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { SignUp } from "@clerk/nextjs";
import FitAuthBanner from "@/app/components/fit-auth-banner";
import Nav from "@/app/components/nav";
import PublicFooter from "@/app/components/public-footer";
import { ACCOUNT_PATH_STEPS } from "@/lib/account-path";
import { fitAuthBannerState, signUpRedirect, type FitAuthBannerState } from "@/lib/fit-handoff";
import styles from "@/app/components/public-ui.module.css";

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
    <div className={styles.site}>
      <Nav />
      <main id="main-content" className={styles.authMain}>
        <div className={`${styles.wrap} ${styles.authLayout}`}>
          <div className={styles.authCopy}>
            <p className={styles.eyebrow}>Free account</p>
            <h1 className={styles.pageTitle}>Keep going after the fit check.</h1>
            <p className={styles.summary}>
              A free CareerOS account can save the CV from a check, watch jobs and score later matches, prepare an application pack you review, and remind you to follow up.
            </p>
            <ol className={styles.authSteps}>
              {ACCOUNT_PATH_STEPS.map((step) => (
                <li key={step.title}>
                  <strong>{step.title}.</strong> {step.body}
                </li>
              ))}
            </ol>
            <p className={styles.note}>
              The fit check itself stays free with no account. <Link href="/cv-fit-check" className={styles.inlineLink}>Check a CV first</Link>
            </p>
          </div>
          <div className={styles.authPanel}>
            {banner && <FitAuthBanner state={banner} />}
            {redirect ? <SignUp forceRedirectUrl={redirect} /> : <p className={styles.note}>Loading sign up…</p>}
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
