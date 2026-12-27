import Link from "next/link";
import { ACCOUNT_PATH_STEPS } from "@/lib/account-path";
import styles from "./public-ui.module.css";

export default function AccountPath({
  headingId = "after-the-check-heading",
}: {
  headingId?: string;
}) {
  return (
    <section id="after-the-check" className={styles.section} aria-labelledby={headingId}>
      <div className={styles.wrap}>
        <p className={styles.eyebrow}>After the fit report</p>
        <h2 id={headingId} className={styles.title}>The check is the start. A free account can keep going.</h2>
        <p className={styles.summary}>
          The free report needs no account. If you want CareerOS to stay with the search, a free account can save the CV, watch jobs, prepare a pack you review, and remind you to follow up.
        </p>
        <ol className={styles.pathList}>
          {ACCOUNT_PATH_STEPS.map((step, index) => (
            <li key={step.title}>
              <span aria-hidden="true" className={styles.eyebrow}>{String(index + 1).padStart(2, "0")}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </li>
          ))}
        </ol>
        <div className={styles.heroActions}>
          <a href="#fit-check" className={styles.button}>Run the free check</a>
          <Link href="/sign-up" className={styles.secondary}>Create a free account</Link>
        </div>
        <p className={styles.note}>CareerOS never submits an application or emails an employer for you.</p>
      </div>
    </section>
  );
}
