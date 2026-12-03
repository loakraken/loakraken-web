import { whole } from "@/lib/stats/model";
import styles from "./rank-podium.module.css";

/** The mark is out of flow; all table cells keep their original dimensions. */
export function RankNumber({ rank }: { rank: number | null | undefined }) {
  const top = rank === 1 || rank === 2 || rank === 3 ? rank : undefined;
  return <span className={styles.rank} data-top-rank={top}>{whole(rank)}</span>;
}

/**
 * A row's change since yesterday's ranking (api #1287, PM 총괄 12-02), on a small line under the rank number: '▲3',
 * '▼2', '–' (same), '새' (not ranked yesterday). The line is held on every view the api compares (decided from the
 * request), blank until the answer says something, so nothing moves when it arrives; inside the row's own 44px, so
 * no row grows. Read as words, not arrows.
 *
 * The mark and the words are drawn by the element's own ::before / ::after from its data attributes, never as text in
 * the cell: the rank cell's text stays the rank number alone (what the podium marks, copying and the table checks read).
 * ::before is the visible mark with an empty alternative; ::after is the words, visually hidden but read aloud.
 */
export function RankChange({ change }: { change: number | "new" | null }) {
  const [mark, words, direction] =
    change == null
      ? [" ", "", undefined]
      : change === "new"
        ? ["새", "어제 순위에 없음", "new"]
        : change > 0
          ? [`▲${whole(change)}`, `어제보다 ${whole(change)}계단 올라감`, "up"]
          : change < 0
            ? [`▼${whole(-change)}`, `어제보다 ${whole(-change)}계단 내려감`, "down"]
            : ["–", "어제와 같음", "same"];
  return <span className={styles.change} data-direction={direction} data-rank-change="" data-mark={mark} data-words={words || undefined} />;
}
