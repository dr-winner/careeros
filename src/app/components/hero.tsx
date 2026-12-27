"use client";

import Link from "next/link";
import { usePostHog } from "posthog-js/react";
import styles from "./public-ui.module.css";

const evidence = [
  { label: "Analyse sales with Excel", state: "Shown", match: true },
  { label: "Write SQL queries", state: "Shown", match: true },
  { label: "Build Power BI dashboards", state: "Not shown", match: false },
] as const;

export default function Hero() {
  const posthog = usePostHog();
  return (
    <section className={styles.hero} aria-labelledby="home-title">
      <div className={`${styles.wrap} ${styles.heroLayout}`}>
        <div>
          <p className={styles.eyebrow}>A career agent for the next application</p>
          <h1 id="home-title" className={styles.headline}>Know your fit <em>before you apply.</em></h1>
          <p className={styles.summary}>Compare a job advert with your CV. See what your experience already shows, what’s missing, and one useful edit before you send it. No account needed.</p>
          <div className={styles.heroActions}>
            <a href="#fit-check" className={styles.button} onClick={() => posthog?.capture("fit_cta_clicked", { placement: "hero" })}>Check my fit <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none"><path d="m5 5 9 9m0-6v6H8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></a>
            <Link href="/cv-fit-check#fit-example" className={styles.secondary}>See a worked example</Link>
          </div>
          <p className={styles.note}>Free, no account needed. Built in Ghana for job seekers everywhere. After the report, a free account can watch jobs, score them against your saved CV, prepare a pack you review, and remind you to follow up.</p>
        </div>
        <figure className={styles.board} aria-label="Illustrative fit check for a Data Analyst role">
          <div className={styles.boardHeader}><span>CareerOS / Fit report</span><span className={styles.sample}>Worked example</span></div>
          <div className={styles.boardCanvas}>
            <div className={styles.boardRole}>
              <div><span>Accra, Ghana · Example advert</span><strong>Data Analyst</strong></div>
              <div><b>75%</b><span>illustrative fit</span></div>
            </div>
            <ul className={styles.matrix} aria-label="Requirements against CV evidence">
              {evidence.map(({ label, state, match }) => <li key={label}><span>{label}</span><span className={match ? styles.matches : styles.gap}>{state}</span></li>)}
            </ul>
          </div>
          <figcaption className={styles.boardCaption}><strong>One useful edit:</strong> If you’ve built a Power BI dashboard, say what it tracked and who used it.</figcaption>
        </figure>
      </div>
    </section>
  );
}
