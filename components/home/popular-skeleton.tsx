import type { CSSProperties } from "react";
import { SkeletonValue } from "@/components/ui/skeleton";
import styles from "./home.module.css";

/** A full list's rows (the backend gives 10 for both popular cards). */
export const POPULAR_ROWS = 10;

// The same rows every time: built once.
const ROWS = Array.from({ length: POPULAR_ROWS }, (_, i) => (
  <li key={i}>
    <span className={styles.skeletonRow}>
      <b className={styles.rank}>&nbsp;</b>
      <span className={styles.recentName}>
        <strong>
          <SkeletonValue chars={8} />
        </strong>
        <small>
          <SkeletonValue chars={10} />
        </small>
      </span>
    </span>
  </li>
));

/**
 * The first wait for a popular list (인기 검색 캐릭터, 인기 길드) when the first HTML came without it (the server's
 * ask ran out of time or failed, and the browser asks again): grey rows shaped like the list's own rows (rank, a name
 * line and a small line), so the card is already as tall as a full list. A reader who has scrolled down to the card
 * then sees nothing below it move when the list comes (#2581). The text is for screen readers, like the market
 * board's loading rows.
 */
export function PopularSkeleton({ label }: { label: string }) {
  return (
    <>
      <p className={styles.srOnly} role="status">
        {label}
      </p>
      <ol className={styles.popular} aria-hidden="true" style={{ "--rows": POPULAR_ROWS } as CSSProperties}>
        {ROWS}
      </ol>
    </>
  );
}
