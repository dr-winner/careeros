import type { Metadata } from "next";
import Nav from "../components/nav";
import LeadMagnet from "../components/lead-magnet";
import PublicFooter from "../components/public-footer";
import styles from "../components/public-ui.module.css";

export const metadata: Metadata = {
  title: "Free CV Fit Checker for Job Adverts | CareerOS",
  description: "Compare your CV with any Ghana or remote job advert. See what matches and one practical edit to make before you apply. No account needed.",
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
            <p className={styles.summary}>See what the advert asks for, what your CV actually proves, and what to improve. No account needed.</p>
          </div>
        </header>
        <LeadMagnet />
        <section id="fit-example" aria-labelledby="fit-example-heading" className={styles.section}>
          <div className={styles.wrap}>
            <p className={styles.eyebrow}>Worked example / Fictional advert and CV</p>
            <h2 id="fit-example-heading" className={styles.title}>Data Analyst in Accra</h2>
            <div className={styles.exampleRow}>
              <article className={styles.exampleTile}>
                <h3>What the job asks for</h3>
                <p>Build weekly reporting dashboards. Use Excel and SQL to analyse sales data, then present results in Power BI to the operations team.</p>
              </article>
              <article className={styles.exampleTile}>
                <h3>What the CV actually shows</h3>
                <p>The candidate cleaned weekly sales data, pulled records with SQL, and built Excel reports. The CV doesn’t mention building a Power BI dashboard.</p>
              </article>
            </div>
            <p className={styles.summary}><strong>What to do:</strong> If you’ve used Power BI, name the dashboard you built, what it tracked, and who used it. If you haven’t, don’t add the skill just to improve a score.</p>
            <div className={styles.heroActions}><a href="#fit-check" className={styles.button}>Check my own fit</a></div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
