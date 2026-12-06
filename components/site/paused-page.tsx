import { SiteHeader } from "@/components/site/site-header";
// Its own module, not the legal one: a shared CSS module in more routes reorders chunks on unrelated pages.
import styles from "./paused-page.module.css";
import { PAUSED_TEXT } from "@/lib/paused-tools";

/**
 * A page turned off by its switch for the 2부 update: the page's title and one plain line, in the site's frame, so a
 * link or bookmark to it still lands somewhere that says why.
 */
export function PausedPage({ title }: { title: string }) {
  return (
    <div className={styles.page}>
      <SiteHeader />
      <main id="main" className={styles.main}>
        <h1>{title}</h1>
        <p className={styles.lead}>{PAUSED_TEXT}</p>
      </main>
    </div>
  );
}
