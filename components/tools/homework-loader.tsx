"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { SiteHeader } from "@/components/site/site-header";
import { useNonce } from "@/components/site/nonce";
import { SCROLL_SCRIPT, holdScroll, releaseScroll } from "@/lib/tools/homework-scroll";
import quote from "./material-quote.module.css";
import styles from "./homework.module.css";

// Homework lives in localStorage, so it renders only in the browser. The
// server sends the same shell — header and a screen-tall main — so the footer
// is below the fold before and after the roster arrives (390 CLS, PM-프론트
// #454).
export const HomeworkLoader = dynamic(() => import("./homework"), {
  ssr: false,
  loading: () => <Shell />,
});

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
