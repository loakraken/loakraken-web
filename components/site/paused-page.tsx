import { SiteHeader } from "@/components/site/site-header";
// Its own module, not the legal one: a shared CSS module in more routes reorders chunks on unrelated pages.
import styles from "./paused-page.module.css";

/** What a page the 2부 update changed shows while its switch is off (official notice 13608, PM 총괄 12-01). */
export const PAUSED_TEXT = "2부 업데이트로 바뀐 기능이라 지금은 보여 드리지 않아요.";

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
