import type { CSSProperties } from "react";
import { SkeletonValue } from "@/components/ui/skeleton";
import { POPULAR_ROWS, type PopularShape } from "@/lib/home/popular-shape";
import styles from "./home.module.css";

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
 *
 * `shape`: how the list looked the last time the server had it (lib/home/popular-shape-memory.ts, #2593). As many grey
 * rows as it drew, or one grey line where the still-counting line goes, so a shorter list leaves no empty room either.
 * Unknown (null): a full list.
 */
export function PopularSkeleton({ label, shape = null }: { label: string; shape?: PopularShape | null }) {
  const rows = shape?.status === "LIST" ? shape.rows : POPULAR_ROWS;
  return (
    <>
      <p className={styles.srOnly} role="status">
        {label}
      </p>
      {shape?.status === "COLLECTING" ? (
        // The still-counting line's own paragraph, one line of grey in place of its words.
        <p className={styles.muted} aria-hidden="true">
          <SkeletonValue chars={14} />
        </p>
      ) : (
        <ol className={styles.popular} aria-hidden="true" style={{ "--rows": rows } as CSSProperties}>
          {rows === POPULAR_ROWS ? ROWS : ROWS.slice(0, rows)}
        </ol>
      )}
    </>
  );
}
