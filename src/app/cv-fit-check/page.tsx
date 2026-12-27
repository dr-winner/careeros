import type { Metadata } from "next";
import Nav from "../components/nav";
import LeadMagnet from "../components/lead-magnet";
import AccountPath from "../components/account-path";
import FitReport from "../components/fit-report";
import PublicFooter from "../components/public-footer";
import { FIT_EXAMPLE_RESULT } from "@/lib/fit-example";
import styles from "../components/public-ui.module.css";

export const metadata: Metadata = {
  title: "Free CV Fit Checker for Job Adverts | CareerOS",
  description: "Compare your CV with any Ghana or remote job advert. See what matches and one practical edit to make before you apply. No account needed. A free account can keep going after the report.",
  alternates: { canonical: "/cv-fit-check" },
  openGraph: {
    title: "Free CV Fit Checker | CareerOS",
    description: "Paste a job advert and your CV. See what matches before you apply.",
    url: "/cv-fit-check",
  },
};

export default function CVFitCheck() {
  return (
    <div className={styles.site}>
      <Nav />
      <main id="main-content">
        <header className={styles.pageIntro}>
          <div className={styles.wrap}>
            <p className={styles.eyebrow}>CareerOS / Free fit checker</p>
            <h1 className={styles.pageTitle}>Compare your CV with a job advert</h1>
            <p className={styles.summary}>See what the advert asks for, what your CV actually proves, and what to improve. No account needed. After the report, a free account can save the CV, watch scored jobs, prepare a pack you review, and remind you to follow up.</p>
          </div>
        </header>
        <LeadMagnet />
        <section id="fit-example" aria-labelledby="fit-example-heading" className={`${styles.section} ${styles.exampleSection}`}>
          <div className={styles.wrap}>
            <p className={styles.eyebrow}>Worked example / Fictional advert and CV</p>
            <h2 id="fit-example-heading" className={styles.title}>Data Analyst in Accra</h2>
            <p className={styles.summary}>This is the same report a check returns: an estimated fit score, the verdict, what the CV already shows, what is still missing, and one honest next step.</p>
            <div className={`${styles.exampleReport} ${styles.result}`}>
              <FitReport
                result={FIT_EXAMPLE_RESULT}
                eyebrow="Fictional advert and CV · illustrative score"
                title={FIT_EXAMPLE_RESULT.verdict}
              />
            </div>
            <div className={styles.heroActions}><a href="#fit-check" className={styles.button}>Check my own fit</a></div>
          </div>
        </section>
        <AccountPath headingId="fit-after-the-check-heading" />
      </main>
      <PublicFooter />
    </div>
  );
}
