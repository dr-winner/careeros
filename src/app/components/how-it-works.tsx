import Link from "next/link";
import styles from "./public-ui.module.css";

const steps = [
  ["01", "Bring the advert", "Copy the responsibilities and requirements from a job board, employer site, or group chat."],
  ["02", "Compare your CV", "Paste your experience and skills. You can leave out your name, address, and contact details."],
  ["03", "Make one useful edit", "Show the work you’ve actually done. If a requirement isn’t a fit, make that decision before you apply."],
] as const;

export default function HowItWorks() {
  return (
    <section id="how-it-works" className={styles.section} aria-labelledby="fit-how-heading">
      <div className={styles.wrap}>
        <p className={styles.eyebrow}>From advert to action</p>
        <h2 id="fit-how-heading" className={styles.title}>Three steps before you hit apply.</h2>
        <ol className={styles.steps}>
          {steps.map(([number, title, description]) => (
            <li key={number}>
              <span aria-hidden="true" className={styles.eyebrow}>{number}</span>
              <h3>{title}</h3>
              <p>{description}</p>
            </li>
          ))}
        </ol>
        <p className={styles.note}>The free check ends with one useful edit. A free account can keep going from there. Already using CareerOS? <Link href="/sign-in" className={styles.inlineLink}>Sign in to your workspace.</Link></p>
      </div>
    </section>
  );
}
