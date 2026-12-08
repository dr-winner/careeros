import Link from "next/link";
import SocialLinks from "./social-links";
import styles from "./public-ui.module.css";

export default function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`${styles.wrap} ${styles.footerInner}`}>
        <strong>CareerOS <span aria-hidden="true">·</span> Know your fit before you apply.</strong>
        <nav aria-label="Footer navigation">
          <Link href="/about">About</Link>
          <Link href="/employers">For employers</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="mailto:support@careeros.live">Contact</a>
        </nav>
        <SocialLinks className="text-green-100/85" />
      </div>
    </footer>
  );
}
