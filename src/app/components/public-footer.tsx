import Link from "next/link";
import Logo from "./logo";
import SocialLinks from "./social-links";
import styles from "./public-ui.module.css";

export default function PublicFooter() {
  return (
    <footer className={styles.footer}>
      <div className={`${styles.wrap} ${styles.footerInner}`}>
        <Link href="/" aria-label="CareerOS home"><Logo size="md" variant="full" /></Link>
        <nav aria-label="Footer navigation">
          <Link href="/about">About</Link>
          <Link href="/employers">For employers</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="mailto:support@careeros.live">Contact</a>
        </nav>
        <SocialLinks className="text-violet-200" />
      </div>
    </footer>
  );
}
