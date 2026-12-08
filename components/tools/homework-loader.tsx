"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { SiteHeader } from "@/components/site/site-header";
import { useNonce } from "@/components/site/nonce";
import { PartBoundary, type PartFailure } from "@/components/ui/part-boundary";
import { PartFailed } from "@/components/ui/part-failed";
import { reloadable } from "@/components/ui/reloadable";
import { SCROLL_SCRIPT, holdScroll, releaseScroll } from "@/lib/tools/homework-scroll";
import quote from "./material-quote.module.css";
import styles from "./homework.module.css";

// Homework lives in localStorage, so it renders only in the browser. The
// server sends the same shell — header and a screen-tall main — so the footer
// is below the fold before and after the roster arrives (390 CLS, PM-프론트
// #454). A load that failed is not kept: [다시 불러오기] asks again (#2540).
const Homework = reloadable(
  () => import("./homework"),
  (load) =>
    dynamic(load, {
      ssr: false,
      loading: () => <Shell />,
    }),
);

/**
 * The homework tool. When its code does not come (or drawing it fails), the header and page stay, with the tool's own
 * line in its place (#2540): before, Next's whole-page error screen took the header too.
 */
export function HomeworkLoader() {
  return (
    <PartBoundary part="숙제 체크" fallback={(failure) => <Failed failure={failure} />}>
      <Homework />
    </PartBoundary>
  );
}

function Shell() {
  const nonce = useNonce();
  // Left without the page taking the spot (a move inside the site while the code loads, the code failing):
  // the browser restores the scroll again. Held while shown, so a development remount keeps it.
  useEffect(() => {
    holdScroll();
    return releaseScroll;
  }, []);
  return (
    <div className={quote.page}>
      {/* Before the browser restores the scroll on this short shell (#2378): the page does it once the
          roster is drawn. Server HTML only; a move inside the site does not run it. */}
      <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SCROLL_SCRIPT }} suppressHydrationWarning />
      <SiteHeader />
      <main className={styles.main}>
        <p role="status" style={{ padding: "48px 24px", textAlign: "center", color: "var(--muted-foreground)" }}>
          숙제 체크를 불러오고 있어요.
        </p>
      </main>
    </div>
  );
}

/** The shell's frame, with the tool's line where its loading line was (always drawn in the browser: no script). */
function Failed({ failure }: { failure: PartFailure }) {
  return (
    <div className={quote.page}>
      <SiteHeader />
      <main className={styles.main}>
        <PartFailed failure={failure} what="도구를" className="px-6 py-12" />
      </main>
    </div>
  );
}
